// Rick's Phaser starter: a square you steer with the arrow keys, coins to collect, a score.
// Everything is drawn with shapes: no copyrighted art, fonts or sounds (asset-library rule).
// window.rickGame is the test hook: { ready, score, coins, moveRight() }.
class MainScene extends Phaser.Scene {
  constructor() {
    super("main");
  }
  create() {
    this.score = 0;
    this.player = this.add.rectangle(80, 240, 32, 32, 0x4cc9f0);
    this.coins = [180, 300, 420, 540].map((x) => this.add.circle(x, 240, 10, 0xffd166));
    this.label = this.add.text(12, 10, "Score 0", { fontFamily: "monospace", fontSize: "20px", color: "#ffffff" });
    this.keys = this.input.keyboard.createCursorKeys();
    window.rickGame = {
      ready: true,
      get score() { return window.rickGameScene.score; },
      get coins() { return window.rickGameScene.coins.filter((c) => c.active).length; },
      moveRight: (px) => { window.rickGameScene.player.x += px; },
    };
    window.rickGameScene = this;
  }
  update() {
    const speed = 4;
    if (this.keys.left.isDown) this.player.x -= speed;
    if (this.keys.right.isDown) this.player.x += speed;
    if (this.keys.up.isDown) this.player.y -= speed;
    if (this.keys.down.isDown) this.player.y += speed;
    for (const c of this.coins) {
      if (c.active && Phaser.Math.Distance.Between(this.player.x, this.player.y, c.x, c.y) < 24) {
        c.destroy();
        this.score += 10;
        this.label.setText(`Score ${this.score}`);
      }
    }
  }
}

new Phaser.Game({
  type: Phaser.CANVAS,
  width: 640,
  height: 480,
  backgroundColor: "#1b1b2f",
  scene: MainScene,
});
