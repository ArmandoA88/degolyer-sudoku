'use client';

import {Check,Gift,Monitor,Sparkles,Users} from 'lucide-react';
import {BlockAvatar} from './block-avatar';
import type {BlockAvatar as BlockAvatarData} from '../lib/types';

type GameChoice='play'|'dots'|'connect-four';
export function GameMosaic({name,coins,avatar,hasPuzzle,onChoose,onShop,disabled=false}:{name:string;coins:number;avatar:BlockAvatarData;hasPuzzle:boolean;onChoose:(game:GameChoice)=>void;onShop:()=>void;disabled?:boolean}){
 return <div className="game-home">
  <div className="page-heading game-home-heading"><div><div className="eyebrow">YOUR CLASSROOM GAME ROOM</div><h1>What will you play, {name.split(' ')[0]}?</h1><p>Pick a game, build your skills, and earn coins for your block buddy.</p></div><span className="pill game-count"><Check size={15}/>3 games ready to play</span></div>
  <div className="game-mosaic" aria-label="Available games">
   <button className="game-tile game-tile-sudoku" aria-label="Play Sudoku" onClick={()=>onChoose('play')} disabled={disabled}>
    <div className="game-tile-top"><span className="game-kind">NUMBER PUZZLE</span><span className="game-ready">Ready to play</span></div>
    <div className="mosaic-sudoku-art" aria-hidden="true">{[1,0,3,0,0,4,0,2,2,0,4,0,0,3,0,1].map((value,index)=><span className={value?'given':''} key={index}>{value||''}</span>)}<i><Sparkles size={23}/></i></div>
    <div className="game-tile-copy"><h2>Sudoku</h2><p>Every number has a place. Can you find it?</p><span className="game-players"><Monitor size={16}/>Play on your own · 5 levels</span><span className="game-reward">Earn 1–120 coins per puzzle</span></div>
    <span className="game-tile-action">{hasPuzzle?'Open my saved puzzle':'Play Sudoku'}</span>
   </button>
   <button className="game-tile game-tile-dots" aria-label="Play Dots and Boxes" onClick={()=>onChoose('dots')} disabled={disabled}>
    <div className="game-tile-top"><span className="game-kind">CONNECT & COLLECT</span><span className="game-ready">Ready to play</span></div>
    <svg className="mosaic-dots-art" viewBox="0 0 240 150" aria-hidden="true"><rect x="50" y="25" width="65" height="65" rx="8" fill="#91d4cb"/><rect x="115" y="25" width="65" height="65" rx="8" fill="#cdebe7"/><path d="M50 25h130v65H50V25m65 0v65M50 90v40h65V90" fill="none" stroke="#087b80" strokeWidth="7" strokeLinecap="round"/><path d="M180 90v40h-65" fill="none" stroke="#9abec5" strokeWidth="4" strokeDasharray="5 9"/>{[25,90,130].flatMap(y=>[50,115,180].map(x=><circle key={`${x}-${y}`} cx={x} cy={y} r="7" fill="#123c58"/>))}<text x="82" y="69" textAnchor="middle" fill="#08666e" fontSize="26" fontWeight="800">1</text></svg>
    <div className="game-tile-copy"><h2>Dots &amp; Boxes</h2><p>Connect the dots. Close a square. Take another turn!</p><span className="game-players"><Users size={16}/>Computer or a classmate</span><span className="game-reward">15 coins to finish · up to 35 to win</span></div>
    <span className="game-tile-action">Play Dots &amp; Boxes</span>
   </button>
   <button className="game-tile game-tile-connect" aria-label="Play Connect Four" onClick={()=>onChoose('connect-four')} disabled={disabled}>
    <div className="game-tile-top"><span className="game-kind">FOUR IN A ROW</span><span className="game-ready">New game</span></div>
    <div className="mosaic-connect-art" aria-hidden="true">{[0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,2,1,0,0,0,0,1,2,1,2,0,0,0,2,1,2,1,0,0,0].map((value,index)=><i className={`piece-${value}`} key={index}/>)}<b/></div>
    <div className="game-tile-copy"><h2>Connect Four</h2><p>Drop a disc and plan ahead. Line up four to win.</p><span className="game-players"><Users size={16}/>Computer or a classmate</span><span className="game-reward">15 coins to finish · up to 35 to win</span></div>
    <span className="game-tile-action">Play Connect Four</span>
   </button>
  </div>
  <section className="game-home-buddy card"><div className="game-home-buddy-art"><BlockAvatar avatar={avatar} decorative/></div><div><div className="eyebrow">PLAY. EARN. MAKE IT YOURS.</div><h2>Big personality starts with small wins.</h2><p>Every game can earn avatar coins. Finish a Dots &amp; Boxes or Connect Four round and both players earn coins, with extra for a win or a draw.</p><span className="game-home-wallet">{coins.toLocaleString()} coins saved · 150 accessories to explore</span></div><button className="btn" onClick={onShop} disabled={disabled}><Gift size={17}/>Visit my avatar shop</button></section>
  <p className="game-home-note">Your games and avatar stay saved with your account. Cancelled tables and forfeits do not earn coins.</p>
 </div>;
}
