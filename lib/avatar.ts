import type { AvatarAccessory, AvatarAccessoryFamily, AvatarCollection, BlockAvatar } from './types';

export const AVATAR_COLORS = [
  {id:'ocean',name:'Ocean',hex:'#4689ce'},
  {id:'coral',name:'Coral',hex:'#ed8c79'},
  {id:'sunshine',name:'Sunshine',hex:'#f0c65c'},
  {id:'mint',name:'Mint',hex:'#69b89c'},
  {id:'violet',name:'Violet',hex:'#a18cce'},
] as const;
export const AVATAR_FACES = [
  {id:'smile',name:'Happy'}, {id:'focus',name:'Focused'}, {id:'cool',name:'Cool'},
] as const;
const CLASSIC_ITEMS = [
  {id:'cap',name:'Explorer cap',cost:100,description:'A little cap for your next puzzle adventure.'},
  {id:'beanie',name:'Cozy beanie',cost:150,description:'A striped knit hat with a fluffy pom-pom.'},
  {id:'bow',name:'Celebration bow',cost:180,description:'A bright berry bow for every small victory.'},
  {id:'headphones',name:'Beat headphones',cost:250,description:'Cushioned headphones with a golden music note.'},
  {id:'wizard',name:'Star wizard hat',cost:350,description:'A tall purple hat sprinkled with puzzle magic.'},
  {id:'crown',name:'Puzzle crown',cost:400,description:'A golden crown for your block buddy.'},
  {id:'pirate',name:'Treasure captain hat',cost:450,description:'Sail toward your next discovery in a captain hat.'},
  {id:'flower',name:'Sunflower hat',cost:500,description:'A sunny flower with a leafy green brim.'},
  {id:'wings',name:'Dream wings',cost:600,description:'Give your block buddy a pair of wings.'},
  {id:'astronaut',name:'Space explorer helmet',cost:750,description:'A silver space helmet with a clear blue visor.'},
  {id:'halo',name:'Starlight halo',cost:900,description:'A glowing golden halo with little trailing stars.'},
  {id:'dragon',name:'Emerald dragon set',cost:1200,description:'Emerald wings and curved horns for a brave buddy.'},
  {id:'robot',name:'Robot antenna set',cost:1500,description:'Antennae, side panels, and a bright robot badge.'},
  {id:'saturn',name:'Saturn orbit',cost:1800,description:'A tiny planet hat and a colorful orbit around your buddy.'},
  {id:'aurora',name:'Aurora guardian set',cost:2500,description:'Rainbow crystal wings and a shining star crest.'},
] as const satisfies readonly {id:AvatarAccessoryFamily;name:string;cost:number;description:string}[];

export const AVATAR_FAMILIES = [
  {id:'cap',name:'Caps'}, {id:'beanie',name:'Beanies'}, {id:'bow',name:'Bows'},
  {id:'headphones',name:'Headphones'}, {id:'wizard',name:'Wizard hats'},
  {id:'crown',name:'Crowns'}, {id:'pirate',name:'Captain hats'}, {id:'flower',name:'Flower hats'},
  {id:'wings',name:'Wings'}, {id:'astronaut',name:'Space helmets'}, {id:'halo',name:'Halos'},
  {id:'dragon',name:'Dragon sets'}, {id:'robot',name:'Robot sets'}, {id:'saturn',name:'Planet orbits'},
  {id:'aurora',name:'Guardian sets'},
] as const satisfies readonly {id:AvatarAccessoryFamily;name:string}[];

/** Every collection has its own palette and a matching crest on the buddy. */
export const AVATAR_COLLECTIONS = [
  {id:'classic',name:'Classic',primary:'#4689ce',secondary:'#69b89c',light:'#e4f3fc',accent:'#f0c65c',ink:'#173e63',extraCost:0,description:'The original classroom favorites.'},
  {id:'ocean',name:'Ocean',primary:'#197fbd',secondary:'#27c6c8',light:'#d7faff',accent:'#ffce69',ink:'#123e66',extraCost:50,description:'Deep blue and turquoise, with a wave crest.'},
  {id:'forest',name:'Woodland',primary:'#30764a',secondary:'#8fc65a',light:'#e1f3cf',accent:'#e3b269',ink:'#23482e',extraCost:100,description:'Leaf green and warm wood, with a leaf crest.'},
  {id:'sunset',name:'Sunset',primary:'#d66652',secondary:'#f1a559',light:'#fff0d0',accent:'#d593cc',ink:'#713b5f',extraCost:150,description:'Peach, coral, and violet, with a setting-sun crest.'},
  {id:'frost',name:'Frost',primary:'#4c91be',secondary:'#98d5e9',light:'#f1fcff',accent:'#c3b5ed',ink:'#345b80',extraCost:200,description:'Icy blue and silver, with a snowflake crest.'},
  {id:'galaxy',name:'Galaxy',primary:'#7654b1',secondary:'#bc8cde',light:'#efe1ff',accent:'#72e0df',ink:'#3a285f',extraCost:300,description:'Cosmic purple and comet teal, with a shooting-star crest.'},
  {id:'candy',name:'Candy',primary:'#d85f9c',secondary:'#f5a4c8',light:'#fff0f7',accent:'#8edbd1',ink:'#793359',extraCost:400,description:'Berry pink and peppermint, with a heart crest.'},
  {id:'lava',name:'Lava',primary:'#cc5034',secondary:'#ff9a3c',light:'#ffe1a2',accent:'#ffe75a',ink:'#572d35',extraCost:550,description:'Volcanic red and molten gold, with a flame crest.'},
  {id:'golden',name:'Golden',primary:'#be8a2e',secondary:'#e8bc54',light:'#fff2bf',accent:'#fff8e0',ink:'#75501e',extraCost:700,description:'Warm gold and shining cream, with a diamond crest.'},
  {id:'neon',name:'Neon',primary:'#6351c7',secondary:'#75e0cb',light:'#e4fff8',accent:'#e6f35d',ink:'#343365',extraCost:900,description:'Electric violet and bright lime, with a lightning crest.'},
] as const satisfies readonly {id:AvatarCollection;name:string;primary:string;secondary:string;light:string;accent:string;ink:string;extraCost:number;description:string}[];

export type AvatarItem = {id:Exclude<AvatarAccessory,'none'>;name:string;cost:number;description:string;family:AvatarAccessoryFamily;collection:AvatarCollection};

/** Keep the original IDs and order so existing inventories survive every update. */
export const AVATAR_ITEMS:readonly AvatarItem[] = [
  ...CLASSIC_ITEMS.map(item=>({...item,family:item.id,collection:'classic' as const})),
  ...AVATAR_COLLECTIONS.filter(collection=>collection.id!=='classic').flatMap(collection=>CLASSIC_ITEMS.map(item=>({
    id:`${item.id}-${collection.id}` as Exclude<AvatarAccessory,'none'>,
    name:`${collection.name} ${item.name[0].toLowerCase()}${item.name.slice(1)}`,
    cost:item.cost+collection.extraCost,
    description:`${collection.description} ${item.description}`,
    family:item.id,collection:collection.id,
  }))),
];
const avatarItemsById = new Map<string,AvatarItem>(AVATAR_ITEMS.map(item=>[item.id,item]));
export function getAvatarItem(id:unknown):AvatarItem|undefined {return typeof id==='string'?avatarItemsById.get(id):undefined;}

/** Recolor accessory geometry only. The student's chosen body color stays visible. */
export function accessoryPaint(original:string,collection:AvatarCollection):string {
  if(collection==='classic')return original;
  const palette=AVATAR_COLLECTIONS.find(item=>item.id===collection)??AVATAR_COLLECTIONS[0];
  const red=parseInt(original.slice(1,3),16)/255,green=parseInt(original.slice(3,5),16)/255,blue=parseInt(original.slice(5,7),16)/255;
  const lightness=(Math.max(red,green,blue)+Math.min(red,green,blue))/2;
  if(lightness<0.31)return palette.ink;
  if(red>green*1.08&&red>blue*1.15&&lightness>0.56)return palette.accent;
  if(lightness<0.51)return palette.primary;
  return lightness<0.78?palette.secondary:palette.light;
}
export const AWARDS = [
  {id:'first-puzzle',name:'First discovery',description:'Solve your first puzzle.',icon:'\u{1F331}'},
  {id:'puzzle-five',name:'Pattern explorer',description:'Solve 5 puzzles.',icon:'\u{1F9ED}'},
  {id:'puzzle-twenty',name:'Puzzle builder',description:'Solve 20 puzzles.',icon:'\u{1F3C6}'},
  {id:'perfect',name:'Clear thinker',description:'Solve a puzzle without mistakes or power-ups.',icon:'\u{1F31F}'},
  {id:'streak-three',name:'On a roll',description:'Solve 3 puzzles in a row without mistakes.',icon:'\u{1F525}'},
] as const;

export const defaultBlockAvatar = ():BlockAvatar => ({color:'ocean',face:'smile',accessory:'none',level:1,owned:[]});
export function avatarUpgradeCost(level:number):number|null {return Number.isInteger(level)&&level>=1&&level<5?level*30:null;}

/** Sanitize stored data; clients never choose balances, inventory, or levels. */
export function readBlockAvatar(value:unknown):BlockAvatar {
  let data:Partial<BlockAvatar>={};
  try{data=(typeof value==='string'?JSON.parse(value):value)??{};}catch{}
  const owned:string[]=Array.isArray(data.owned)?AVATAR_ITEMS.filter(item=>data.owned!.includes(item.id)).map(item=>item.id):[];
  return {
    color:AVATAR_COLORS.some(item=>item.id===data.color)?data.color!:'ocean',
    face:AVATAR_FACES.some(item=>item.id===data.face)?data.face!:'smile',
    accessory:data.accessory&&owned.includes(data.accessory)&&AVATAR_ITEMS.some(item=>item.id===data.accessory)?data.accessory:'none',
    level:Number.isInteger(data.level)&&Number(data.level)>=1&&Number(data.level)<=5?data.level!:1,
    owned,
  };
}

/** Existing saved totals also qualify when upgrading an old classroom. */
export function earnedAwards(value:unknown,totalSolved:number,streak:number):string[] {
  let stored:Record<string,boolean>={};
  try{stored=(typeof value==='string'?JSON.parse(value):value)??{};}catch{}
  const saved=(key:string)=>stored[key]===true||(stored[key] as unknown)===1;
  const earned:Record<string,boolean>={'first-puzzle':saved('first-puzzle')||totalSolved>=1,'puzzle-five':saved('puzzle-five')||totalSolved>=5,'puzzle-twenty':saved('puzzle-twenty')||totalSolved>=20,'perfect':saved('perfect'),'streak-three':saved('streak-three')||streak>=3};
  return AWARDS.filter(award=>earned[award.id]===true).map(award=>award.id);
}
