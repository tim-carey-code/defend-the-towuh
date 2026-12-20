// Written by scripts/build-art.mjs from art/pixel/. Edit those files, not this one.
// Sizes are art pixels; the game shows them at exactly 2x.
export interface ArtDef {
  file: string; w: number; h: number; frames: number; originX: number; originY: number;
  anims: Record<string, { start: number; end: number; fps: number }>;
}

export const ART = {
  bg_sky: {"file":"art/bg_sky.png","w":640,"h":302,"frames":1,"originX":0,"originY":0,"anims":{}},
  bg_far: {"file":"art/bg_far.png","w":640,"h":112,"frames":1,"originX":0,"originY":1,"anims":{}},
  bg_near: {"file":"art/bg_near.png","w":640,"h":124,"frames":1,"originX":0,"originY":1,"anims":{}},
  bg_street: {"file":"art/bg_street.png","w":640,"h":58,"frames":1,"originX":0,"originY":0,"anims":{}},
  tier_badge: {"file":"art/tier_badge.png","w":24,"h":11,"frames":3,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":2,"fps":3}}},
  tier_frame: {"file":"art/tier_frame.png","w":110,"h":33,"frames":3,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":2,"fps":3}}},
  goon: {"file":"art/goon.png","w":28,"h":31,"frames":4,"originX":0.5,"originY":1,"anims":{"play":{"start":0,"end":3,"fps":8}}},
  scooter: {"file":"art/scooter.png","w":32,"h":30,"frames":4,"originX":0.5,"originY":1,"anims":{"play":{"start":0,"end":3,"fps":10}}},
  mover: {"file":"art/mover.png","w":36,"h":36,"frames":4,"originX":0.5,"originY":1,"anims":{"play":{"start":0,"end":3,"fps":5}}},
  drone: {"file":"art/drone.png","w":34,"h":22,"frames":2,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":1,"fps":14}}},
  icon_pizza: {"file":"art/icon_pizza.png","w":26,"h":26,"frames":1,"originX":0.5,"originY":0.5,"anims":{}},
  icon_laundry: {"file":"art/icon_laundry.png","w":26,"h":26,"frames":1,"originX":0.5,"originY":0.5,"anims":{}},
  icon_bowling: {"file":"art/icon_bowling.png","w":26,"h":26,"frames":1,"originX":0.5,"originY":0.5,"anims":{}},
  icon_pigeon: {"file":"art/icon_pigeon.png","w":26,"h":26,"frames":1,"originX":0.5,"originY":0.5,"anims":{}},
  floor_pizza: {"file":"art/floor_pizza.png","w":110,"h":33,"frames":3,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":2,"fps":8}}},
  floor_laundry: {"file":"art/floor_laundry.png","w":110,"h":33,"frames":3,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":2,"fps":8}}},
  floor_bowling: {"file":"art/floor_bowling.png","w":110,"h":33,"frames":3,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":2,"fps":8}}},
  floor_pigeon: {"file":"art/floor_pigeon.png","w":110,"h":33,"frames":3,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":2,"fps":6}}},
  shot_pizza: {"file":"art/shot_pizza.png","w":14,"h":14,"frames":4,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":3,"fps":14}}},
  shot_bowling: {"file":"art/shot_bowling.png","w":14,"h":14,"frames":4,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":3,"fps":14}}},
  shot_pigeon: {"file":"art/shot_pigeon.png","w":22,"h":20,"frames":4,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":3,"fps":14}}},
  shot_zap: {"file":"art/shot_zap.png","w":16,"h":16,"frames":4,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":3,"fps":20}}},
  coin: {"file":"art/coin.png","w":12,"h":12,"frames":4,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":3,"fps":10}}},
  impact: {"file":"art/impact.png","w":24,"h":24,"frames":4,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":3,"fps":20}}},
  splat: {"file":"art/splat.png","w":64,"h":40,"frames":4,"originX":0.5,"originY":0.8,"anims":{"play":{"start":0,"end":3,"fps":16}}},
  overcharge: {"file":"art/overcharge.png","w":118,"h":37,"frames":2,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":1,"fps":8}}},
  super: {"file":"art/super.png","w":16,"h":25,"frames":6,"originX":0.5,"originY":1,"anims":{"idle":{"start":0,"end":1,"fps":2},"ride":{"start":2,"end":3,"fps":8},"cheer":{"start":4,"end":5,"fps":6}}},
  elevator_car: {"file":"art/elevator_car.png","w":20,"h":32,"frames":1,"originX":0.5,"originY":0.5,"anims":{}},
  roof: {"file":"art/roof.png","w":118,"h":52,"frames":1,"originX":0.5,"originY":1,"anims":{}},
  door: {"file":"art/door.png","w":14,"h":26,"frames":2,"originX":0,"originY":1,"anims":{"play":{"start":0,"end":1,"fps":10}}},
  scaffold: {"file":"art/scaffold.png","w":110,"h":33,"frames":1,"originX":0,"originY":0,"anims":{}},
  lot: {"file":"art/lot.png","w":134,"h":33,"frames":1,"originX":0.5,"originY":1,"anims":{}},
  ui_panel: {"file":"art/ui_panel.png","w":24,"h":24,"frames":1,"originX":0,"originY":0,"anims":{}},
  ui_focus: {"file":"art/ui_focus.png","w":16,"h":16,"frames":1,"originX":0,"originY":0,"anims":{}},
  ui_green: {"file":"art/ui_green.png","w":16,"h":16,"frames":4,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":3,"fps":0}}},
  ui_purple: {"file":"art/ui_purple.png","w":16,"h":16,"frames":4,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":3,"fps":0}}},
  ui_red: {"file":"art/ui_red.png","w":16,"h":16,"frames":4,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":3,"fps":0}}},
  ui_blue: {"file":"art/ui_blue.png","w":16,"h":16,"frames":4,"originX":0,"originY":0,"anims":{"play":{"start":0,"end":3,"fps":0}}},
  ui_card_pizza: {"file":"art/ui_card_pizza.png","w":118,"h":46,"frames":1,"originX":0,"originY":0,"anims":{}},
  ui_card_laundry: {"file":"art/ui_card_laundry.png","w":118,"h":46,"frames":1,"originX":0,"originY":0,"anims":{}},
  ui_card_bowling: {"file":"art/ui_card_bowling.png","w":118,"h":46,"frames":1,"originX":0,"originY":0,"anims":{}},
  ui_card_pigeon: {"file":"art/ui_card_pigeon.png","w":118,"h":46,"frames":1,"originX":0,"originY":0,"anims":{}},
  ui_bullet: {"file":"art/ui_bullet.png","w":16,"h":16,"frames":3,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":2,"fps":0}}},
  ui_logo: {"file":"art/ui_logo.png","w":242,"h":54,"frames":1,"originX":0.5,"originY":0,"anims":{}},
  ui_icons: {"file":"art/ui_icons.png","w":11,"h":11,"frames":12,"originX":0.5,"originY":0.5,"anims":{"play":{"start":0,"end":11,"fps":0}}},
} as const satisfies Record<string, ArtDef>;

export type ArtKey = keyof typeof ART;
