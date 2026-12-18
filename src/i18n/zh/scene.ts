// Pet window: status text, canvas text, animations.
export const scene: Record<string, string> = {
  // index.html
  'Yier & Bubu Typing · YIERBUBU': '一二和布布敲键盘 · YIERBUBU',
  'Yier & Bubu Typing': '一二和布布敲键盘',
  'Choose character': '选择角色',
  'Key projection': '按键投影',
  'Keyboard layout': '键盘布局',
  '87 keys': '87 键',
  '98 keys': '98 键',
  '104 keys': '104 键',
  '108 keys': '108 键',
  'Yier sitting at the keyboard and mouse': '一二坐在键盘和鼠标前',
  'The Yier & Bubu animation requires a browser with Canvas support.': '一二和布布的动画需要浏览器支持 Canvas。',
  'Stretch!': '点我伸懒腰',
  'Move the mouse, type, click a keycap, hold the head to rub it, or hold the left cheek to pinch it':
    '移动鼠标、敲键盘、点按键帽，按住头顶揉一揉，或按住左脸颊捏一捏',

  // Pet window (main.ts)
  'The Yier & Bubu scene requires Canvas 2D, a character selector and a key status indicator.':
    '一二和布布的画面需要 Canvas 2D、角色选择和按键状态提示。',
  'Unable to create the character pack test-render canvas': '无法创建角色包试绘画布',
  'Browser demo mode does not support loading external character packs': '浏览器演示模式不支持加载外置角色包',
  'Hold the head to rub it, hold the left cheek to pinch it, drag the body or keyboard to move the pet, right-click to open the pet menu':
    '按住头顶揉一揉，按住左脸颊捏一捏，拖动身体或键盘移动桌宠，右键打开桌宠菜单',
  'Failed to open the pet menu': '打开桌宠菜单失败',
  'Time for a break': '休息时间到',

  '{name} is slacking off': '{name}正在摸鱼',
  '{name} is sneaking a look at the phone': '{name}正在偷偷玩手机',
  '{name} is drinking hot tea': '{name}正在喝热茶',
  '{name} is drinking bubble tea': '{name}正在喝珍珠奶茶',
  '{name} is eating cup noodles': '{name}正在吃泡面',
  '{name} is eating a drumstick': '{name}正在吃鸡腿',
  '{name} is rubbing cheeks': '{name}正在揉脸',
  '{name} is stretching': '{name}正在伸懒腰',
  '{name} is whistling': '{name}正在吹口哨',
  '{name} is touching up makeup': '{name}正在补妆',
  '{name} is picking nose': '{name}正在抠鼻屎',
  '{name} is dozing off': '{name}正在打瞌睡',

  '{name} is kicking off the desk to clock out': '{name}正在蹬桌下班',
  '{name} is popping up from behind the keyboard': '{name}正在从键盘后粗现',
  '{name} is handing over to {other}': '{name}正在交接给{other}',
  "{name}'s cheek is being pinched": '{name}正在被捏脸',
  '{name} is sitting at the keyboard and mouse': '{name}坐在键盘和鼠标前',
  'Selected {name}': '已选择{name}',
  'Switching to {name}': '正在切换到{name}',
  '{name} pressed {key}': '{name}按下 {key} 键',
  '{name} released {key}': '{name}松开 {key} 键',
  '{name} clicked the mouse {button}': '{name}点击鼠标{button}',
  'left button': '左键',
  'right button': '右键',
  'wheel button': '滚轮键',
  "Pinching {name}'s cheek": '正在捏{name}的脸',
  "Rubbing {name}'s head": '正在揉{name}的头',

  // Camera presence moods: main.ts publishes the English, the settings window (presence/status.ts) translates it.
  'Napping until you click the pet.': '在打盹，点一下桌宠才会醒。',
  'You dozed off, so they are napping too.': '你睡着了，它也陪你打起了盹。',
  'Having a drink with you.': '陪你一起喝点东西。',
  'Having a snack with you.': '陪你一起吃点东西。',
  'Slacking off while you are gone.': '你不在，正在摸鱼。',
  'On the phone, just like you.': '和你一样在玩手机。',
  'Slacking off while your eyes are closed.': '趁你闭眼，正在摸鱼。',
  'Slacking off: you have not looked at them for a while. Stare at them to catch them.': '你好久没看它们了，正在摸鱼。盯着它们就能抓个正着。',
  'Look at me! {step}/{total}': '看我！{step}/{total}',
};
