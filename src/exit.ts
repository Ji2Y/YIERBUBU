import { bearToScene, colors, drawBearScene, drawWorkstation, ink, type Character, type Workstation } from './bearScene';
import { clamp, easeOutCubic, smoothStep } from './drawUtils';
import { exitFrames } from './exitPoses';
import { drawKeyboard } from './keyboard';
import { drawMouse } from './mouse';

// Recreates the "kick off the desk and clock out" exit of 697.gif (Yier) and 698.gif (Bubu):
// 0–160ms solid slight sink wind-up in the quiet state + frown, 160–2700ms plays #3–#23 kicking away and spinning out,
// and at the moment of the kick at #9 the keyboard is kicked away and slides in sync, and from #10 a pure vector "Bye!" is drawn.
export const exitMs = 2_700;

const startFrame = 3;
const endFrame = 23;
const trembleFrame = 6;
const kickFrame = 9;
const prepMs = 160;
const frameDurationMs = (exitMs - prepMs) / (endFrame - startFrame + 1);

const gifScale = 2.06;
const originX = 96;
const originY = 2;
const poseScale = gifScale * 240 / 640;

const noRub = { x: 0, y: 0, amount: 0 };

// Hand-written "Bye!" label (positioned in the original 240×240 GIF coordinate system).
const clockOutLabel = 'Bye!';
const clockOutLabelFont = '900 30px "ZCOOL KuaiLe", "Marker Felt", "Chalkboard SE", "Comic Sans MS", "YouYuan", cursive, sans-serif';

// #3–#5 refresh on a pose timer; from #6 the desk shaking, sliding out and the text are drawn continuously.
export function exitHoldUntil(time: number): number {
  const frame = Math.floor((time - prepMs) / frameDurationMs);
  if (frame < 0 || startFrame + frame >= trembleFrame) return 0;
  return prepMs + (frame + 1) * frameDurationMs;
}

function drawTransitionBrows(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.transform(bearToScene.a, bearToScene.b, bearToScene.c, bearToScene.d, bearToScene.e, bearToScene.f);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(82, 95);
  ctx.lineTo(90, 99);
  ctx.moveTo(140, 95);
  ctx.lineTo(132, 99);
  ctx.stroke();
  ctx.restore();
}

function drawExitPose(
  ctx: CanvasRenderingContext2D,
  character: Character,
  rawFrame: number,
): void {
  const isBubu = character === '布布';
  // #22, #23: the character has left the frame; the desk and text keep playing.
  const frame = exitFrames[Math.floor(rawFrame) - startFrame];
  if (!frame) return;
  const pose = frame[character];

  // #14–#17: move the original art's right boundary outside the canvas, to avoid cutting off early as it exits.
  const exitSlideX = 10 * smoothStep((rawFrame - 14) / 3);
  ctx.save();
  ctx.translate(originX + exitSlideX, originY);
  ctx.scale(poseScale, poseScale);
  ctx.fillStyle = ink;
  ctx.fill(pose.outline, 'evenodd');
  ctx.fillStyle = colors[character].fur;
  ctx.fill(pose.fur, 'evenodd');
  if (frame.limbs) {
    ctx.lineWidth = frame.limbs.width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = ink;
    ctx.stroke(frame.limbs.folds);
  }
  ctx.fillStyle = ink;
  if (pose.pads) ctx.fill(pose.pads);
  if (pose.bow) ctx.fill(pose.bow);
  if (pose.cheeks) {
    ctx.fillStyle = colors[character].blush;
    ctx.fill(pose.cheeks);
  }
  if (pose.mouth) {
    ctx.fillStyle = '#fd7673';
    ctx.fill(pose.mouth);
  }

  const shell = ctx.createLinearGradient(0, frame.chairTop, 0, frame.chairBottom);
  shell.addColorStop(0, isBubu ? '#8b7570' : '#ffc1c3');
  shell.addColorStop(1, isBubu ? '#796764' : '#f2b3b5');
  ctx.fillStyle = shell;
  ctx.fill(isBubu && frame.bubuChair ? frame.bubuChair : frame.chair);
  if (pose.base) {
    ctx.fillStyle = '#d4cecc';
    ctx.fill(pose.base);
  }
  ctx.restore();
}

function drawXiabanText(ctx: CanvasRenderingContext2D, rawFrame: number): void {
  if (rawFrame < 10) return;
  const enter = clamp((rawFrame - 10) / 0.85);
  const pop = 0.84 + 0.16 * easeOutCubic(enter) + 0.04 * Math.sin(enter * Math.PI);
  const bobY = Math.sin((rawFrame - 10) * 0.95) * 1.1;

  ctx.save();
  ctx.globalAlpha *= smoothStep(enter * 1.4);
  ctx.translate(originX + 29 * gifScale, originY + 90 * gifScale + bobY);
  ctx.scale(gifScale * pop, gifScale * pop);
  ctx.translate(-32, -90);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.font = clockOutLabelFont;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Keep a thin white outline in the original art style (readable on dark desktops, no flicker)
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(clockOutLabel, 32, 90);
  ctx.fillStyle = ink;
  ctx.fillText(clockOutLabel, 32, 90);
  ctx.restore();
}

function drawKickedWorkstation(
  ctx: CanvasRenderingContext2D,
  rawFrame: number,
  character: Character,
  { pressDepths, mouse, devicesFacePet, keyboardLayout }: Workstation,
): void {
  const isBubu = character === '布布';
  let kbDx = 0;
  let kbDy = 0;
  let kbRot = 0;
  let mouseDx = 0;
  let mouseDy = 0;

  if (rawFrame >= trembleFrame && rawFrame < kickFrame) {
    const p = (rawFrame - trembleFrame) / (kickFrame - trembleFrame);
    const tremble = Math.sin(p * Math.PI * 5) * 1.4;
    kbDx = -2 * p + tremble * 0.5;
    kbDy = 2 * p + tremble * 0.4;
  } else if (rawFrame >= kickFrame) {
    const kick = easeOutCubic((rawFrame - kickFrame) / 4.2);
    kbDx = -2 - 34 * kick;
    kbDy = 2 + 22 * kick;
    kbRot = (-6.5 * kick * Math.PI) / 180;
    mouseDx = -12 * kick;
    mouseDy = 7 * kick;
  }

  ctx.save();
  ctx.translate(300 + kbDx, 395 + kbDy);
  ctx.rotate(kbRot);
  ctx.translate(-300, -395);
  drawKeyboard(ctx, pressDepths, character, devicesFacePet, keyboardLayout);
  ctx.restore();

  ctx.save();
  ctx.translate(mouseDx, mouseDy);
  drawMouse(ctx, mouse, !isBubu, devicesFacePet);
  ctx.restore();
}

export function drawExit(
  ctx: CanvasRenderingContext2D,
  elapsedMs: number,
  character: Character,
  workstation: Workstation,
): void {
  const t = clamp(elapsedMs, 0, exitMs);

  if (t < prepMs) {
    const p = easeOutCubic(t / prepMs);
    ctx.save();
    ctx.translate(0, 4 * p);
    drawBearScene(ctx, null, null, workstation, character, 'left', noRub, null, undefined, 0);
    if (t >= 60) drawTransitionBrows(ctx);
    ctx.restore();

    drawWorkstation(ctx, workstation, character);
    return;
  }

  const rawFrame = startFrame + (t - prepMs) / frameDurationMs;
  drawExitPose(ctx, character, rawFrame);
  drawXiabanText(ctx, rawFrame);
  drawKickedWorkstation(ctx, rawFrame, character, workstation);
}
