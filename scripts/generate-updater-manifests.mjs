#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function printUsage() {
  console.log(`Usage:
  node scripts/generate-updater-manifests.mjs --dir <artifact-dir> [options]

Options:
  --dir <path>           Directory containing the installers for all three platforms and their .sig files (scanned recursively)
  --out <path>           Manifest output directory (default: same as --dir)
  --version <x.y.z>      Version number (default: version from package.json)
  --tag <vX.Y.Z>         Release tag (default: v<version>)
  --notes <text>         Release notes text
  --notes-file <path>    Read release notes from a file (takes precedence over --notes)
  --github-repo <o/r>    GitHub repo (default: RedIce007/YIERBUBU)
  --gitcode-repo <o/r>   GitCode repo (default: RedIce007/YIERBUBU)
  --sync-repo            Also write latest-gitcode.json to updater/latest-gitcode.json in the repo
  --allow-partial        Allow artifacts for only some platforms (default: all three required)
  -h, --help             Show help
`);
}

function parseArgs(argv) {
  const args = {
    dir: '',
    out: '',
    version: '',
    tag: '',
    notes: '',
    notesFile: '',
    githubRepo: 'RedIce007/YIERBUBU',
    gitcodeRepo: 'RedIce007/YIERBUBU',
    syncRepo: false,
    allowPartial: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    } else if (arg === '--sync-repo') {
      args.syncRepo = true;
    } else if (arg === '--allow-partial') {
      args.allowPartial = true;
    } else if (arg.startsWith('--')) {
      const value = argv[i + 1];
      if (value === undefined) {
        throw new Error(`Option ${arg} is missing a value`);
      }
      i += 1;
      switch (arg) {
        case '--dir':
          args.dir = value;
          break;
        case '--out':
          args.out = value;
          break;
        case '--version':
          args.version = value;
          break;
        case '--tag':
          args.tag = value;
          break;
        case '--notes':
          args.notes = value;
          break;
        case '--notes-file':
          args.notesFile = value;
          break;
        case '--github-repo':
          args.githubRepo = value;
          break;
        case '--gitcode-repo':
          args.gitcodeRepo = value;
          break;
        default:
          throw new Error(`Unknown option: ${arg}`);
      }
    } else {
      throw new Error(`Unrecognized argument: ${arg}`);
    }
  }
  return args;
}

function walkFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

function findArtifactPair(files, matcher, label) {
  const artifacts = files.filter((file) => matcher(path.basename(file)));
  if (artifacts.length === 0) return null;
  if (artifacts.length > 1) {
    throw new Error(`Found multiple ${label} artifacts; keep only the current version:\n  ${artifacts.join('\n  ')}`);
  }
  const artifact = artifacts[0];
  const sigPath = `${artifact}.sig`;
  if (!fs.existsSync(sigPath)) {
    throw new Error(`Missing signature file: ${sigPath}`);
  }
  const signature = fs.readFileSync(sigPath, 'utf8').trim();
  if (!signature) {
    throw new Error(`Signature file is empty: ${sigPath}`);
  }
  return {
    fileName: path.basename(artifact),
    signature,
  };
}

function buildManifest({ version, notes, pubDate, pairs, buildUrl }) {
  const platforms = {};
  if (pairs.windows) {
    platforms['windows-x86_64'] = {
      signature: pairs.windows.signature,
      url: buildUrl(pairs.windows.fileName),
    };
  }
  if (pairs.macos) {
    const entry = {
      signature: pairs.macos.signature,
      url: buildUrl(pairs.macos.fileName),
    };
    platforms['darwin-aarch64'] = entry;
    platforms['darwin-x86_64'] = { ...entry };
  }
  if (pairs.linux) {
    platforms['linux-x86_64'] = {
      signature: pairs.linux.signature,
      url: buildUrl(pairs.linux.fileName),
    };
  }
  return {
    version,
    notes,
    pub_date: pubDate,
    platforms,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dir) {
    printUsage();
    throw new Error('--dir <artifact-dir> is required');
  }

  const inputDir = path.resolve(args.dir);
  if (!fs.existsSync(inputDir) || !fs.statSync(inputDir).isDirectory()) {
    throw new Error(`Directory does not exist: ${inputDir}`);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const rawVersion = (args.version || pkg.version || '').trim();
  const version = rawVersion.replace(/^v/i, '');
  if (!version) {
    throw new Error('Could not determine the version; specify it with --version');
  }
  const tag = (args.tag || `v${version}`).trim();
  const notes = args.notesFile
    ? fs.readFileSync(path.resolve(args.notesFile), 'utf8').trim()
    : args.notes.trim();

  const files = walkFiles(inputDir);
  const pairs = {
    windows: findArtifactPair(files, (name) => name.endsWith('-setup.exe'), 'Windows NSIS'),
    macos: findArtifactPair(files, (name) => name.endsWith('.app.tar.gz'), 'macOS Updater (.app.tar.gz)'),
    linux: findArtifactPair(files, (name) => name.endsWith('.deb'), 'Ubuntu Debian (.deb)'),
  };

  const missing = [];
  if (!pairs.windows) missing.push('Windows (*-setup.exe + .sig)');
  if (!pairs.macos) missing.push('macOS (*.app.tar.gz + .sig)');
  if (!pairs.linux) missing.push('Ubuntu (*.deb + .sig)');

  if (missing.length > 0 && !args.allowPartial) {
    throw new Error(`Missing artifacts or signatures for the following platforms (add --allow-partial to test only some platforms):\n  - ${missing.join('\n  - ')}`);
  }
  if (!pairs.windows && !pairs.macos && !pairs.linux) {
    throw new Error('No usable update artifacts found in the directory');
  }

  const pubDate = new Date().toISOString();
  const githubManifest = buildManifest({
    version,
    notes,
    pubDate,
    pairs,
    buildUrl: (fileName) =>
      `https://github.com/${args.githubRepo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(fileName)}`,
  });
  const gitcodeManifest = buildManifest({
    version,
    notes,
    pubDate,
    pairs,
    buildUrl: (fileName) =>
      `https://gitcode.com/api/v5/repos/${args.gitcodeRepo}/releases/${encodeURIComponent(tag)}/attach_files/${encodeURIComponent(fileName)}/download`,
  });

  const outDir = path.resolve(args.out || inputDir);
  fs.mkdirSync(outDir, { recursive: true });

  const githubOut = path.join(outDir, 'latest.json');
  const gitcodeOut = path.join(outDir, 'latest-gitcode.json');
  fs.writeFileSync(githubOut, `${JSON.stringify(githubManifest, null, 2)}\n`, 'utf8');
  fs.writeFileSync(gitcodeOut, `${JSON.stringify(gitcodeManifest, null, 2)}\n`, 'utf8');

  console.log(`Generated GitHub manifest:  ${githubOut}`);
  console.log(`Generated GitCode manifest: ${gitcodeOut}`);

  if (args.syncRepo) {
    const repoGitcodePath = path.join(repoRoot, 'updater', 'latest-gitcode.json');
    fs.mkdirSync(path.dirname(repoGitcodePath), { recursive: true });
    fs.writeFileSync(repoGitcodePath, `${JSON.stringify(gitcodeManifest, null, 2)}\n`, 'utf8');
    console.log(`Also wrote to repo path: ${repoGitcodePath}`);
  }
}

try {
  main();
} catch (error) {
  console.error(`Failed to generate manifests: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
