'use client';

import {useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {ArrowRight,Check,ChevronDown,Grid2X2,Monitor,Plus,RefreshCw,Trophy,Users,X} from 'lucide-react';
import {DOTS_SIZES,dotsEdgeInfo} from '../lib/dots';
import type {DotsDifficulty} from '../lib/dots';
import type {DotsMatch,DotsState} from '../lib/dots-types';

type Learner={id:string;name:string};
const difficultyNames:Record<DotsDifficulty,string>={easy:'Easy',medium:'Medium',hard:'Hard'};
const EMPTY_DOTS:DotsState={match:null,lobbies:[],history:[],coins:0};
const initials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
const opponentName=(match:DotsMatch,studentId:string)=>match.players.find(player=>player&&player.id!==studentId)?.name??'a classmate';
const resultText=(match:DotsMatch,studentId:string)=>match.status==='cancelled'?'Table cancelled':match.board.winner==='draw'?'A draw!':match.players[match.board.winner??0]?.id===studentId?'You won!':`${match.players[match.board.winner??0]?.name??'Your opponent'} won`;

/** Dots requests keep their own state so polling cannot replace the saved Sudoku. */
export function DotsGame({student,apiEndpoint='/api/game',onCoinsChange}:{student:Learner;apiEndpoint?:string;onCoinsChange?:(coins:number)=>void}){
 const [data,setData]=useState<DotsState>(EMPTY_DOTS),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[connected,setConnected]=useState(true),[error,setError]=useState('');
 const [size,setSize]=useState(4),[mode,setMode]=useState<'computer'|'student'>('computer'),[difficulty,setDifficulty]=useState<DotsDifficulty>('easy'),[confirmLeave,setConfirmLeave]=useState(false),[saved,setSaved]=useState('Saved matches load with your account.');
 const mounted=useRef(false),busyRef=useRef(false),sequence=useRef(0),polling=useRef(false),controllers=useRef(new Set<AbortController>());
 const walletCallback=useRef(onCoinsChange);walletCallback.current=onCoinsChange;
 const request=useCallback(async(payload:Record<string,unknown>)=>{
  const ticket=++sequence.current,controller=new AbortController();controllers.current.add(controller);
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(apiEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'dots',...payload}),signal:controller.signal,cache:'no-store'});
   const body=await response.json() as {dots?:DotsState;error?:string};
   if(!response.ok)throw Object.assign(new Error(body.error||'This match could not be loaded. Please try again.'),{status:response.status});
   if(!body.dots)throw new Error('The server did not return the match. Please try again.');
   if(mounted.current&&ticket===sequence.current){setData(body.dots);setConnected(true);setLoading(false);walletCallback.current?.(body.dots.coins)}
   return body.dots;
  }finally{clearTimeout(timeout);controllers.current.delete(controller)}
 },[apiEndpoint]);
 const refresh=useCallback(async()=>{
  if(busyRef.current||polling.current)return;
  polling.current=true;
  try{await request({command:'state'})}catch(e){if(mounted.current){setConnected(false);setLoading(false);if(e instanceof Error&&'status' in e&&e.status===401)setError('Your sign-in has expired. Sign in again with the same name and PIN to continue your saved match.')}}finally{polling.current=false}
 },[request]);
 useEffect(()=>{
  mounted.current=true;setData(EMPTY_DOTS);setLoading(true);setError('');setConfirmLeave(false);
  void refresh();const timer=setInterval(()=>{if(document.visibilityState!=='hidden')void refresh()},2500);
  const visible=()=>{if(document.visibilityState==='visible')void refresh()};document.addEventListener('visibilitychange',visible);
  return()=>{mounted.current=false;++sequence.current;clearInterval(timer);document.removeEventListener('visibilitychange',visible);for(const controller of controllers.current)controller.abort();controllers.current.clear()};
 },[student.id,refresh]);
 async function act(payload:Record<string,unknown>){
  if(busyRef.current)return;busyRef.current=true;setBusy(true);setError('');
  try{await request(payload);if(mounted.current){setConfirmLeave(false);setSaved(payload.command==='move'?'Your move is saved.':payload.command==='leave'?'Your match result is saved.':'Your match is saved.')}}
  catch(e){if(mounted.current){setError(e instanceof Error?e.message:'This change could not be saved.');if(e instanceof Error&&'status' in e){if(e.status===409){try{await request({command:'state'})}catch{setConnected(false)}}}else{setConnected(false);try{await request({command:'state'})}catch{}}}}
  finally{busyRef.current=false;if(mounted.current)setBusy(false)}
 }
 const match=data.match,active=match?.status==='waiting'||match?.status==='playing';
 const myPlayer=match?.players.findIndex(player=>player?.id===student.id)??-1;
 const earned=match&&myPlayer>=0?match.rewards?.[myPlayer]??0:0;
 const myTurn=!!match&&match.status==='playing'&&match.board.turn===myPlayer;
 const turnName=match?.players[match?.board.turn??0]?.name??'Your classmate';
 const status=match?.status==='waiting'?'Waiting for a classmate':match?.status==='completed'?resultText(match,student.id):match?.status==='cancelled'?'This table was cancelled':myTurn?'Your turn. Connect two dots!':`${turnName}’s turn`;
 return <div className="dots-game">
  <div className="page-heading"><div><div className="eyebrow">CONNECT. CLOSE. COLLECT SQUARES.</div><h1>Dots &amp; Boxes</h1><p>Challenge a classmate or practice with the computer.</p></div><span className="pill dots-saved-badge"><Check size={13}/>Matches stay saved</span></div>
  {!connected&&<div className="dots-network" role="status"><div><strong>Reconnecting to the classroom…</strong><p>Your last confirmed move is saved. The board will refresh when the server returns.</p></div><button className="btn small outline" disabled={busy} onClick={()=>void refresh()}><RefreshCw size={13}/>Try again</button></div>}
  {error&&<div className="dots-error" role="alert"><span>{error}</span><button className="icon-btn" aria-label="Dismiss Dots and Boxes message" onClick={()=>setError('')}><X size={16}/></button></div>}
  {loading?<section className="card dots-loading" role="status"><RefreshCw size={23}/><h2>Opening your game table…</h2><p>Checking for your saved match.</p></section>:<div className="dots-layout">
   <div className="dots-main">
    {match&&<section className={`card dots-match ${match.status==='completed'?'dots-finished':''}`}>
     <div className="dots-match-heading"><div><span className="eyebrow">{match.mode==='computer'?`COMPUTER · ${difficultyNames[match.difficulty??'easy'].toUpperCase()}`:'CLASSMATE MATCH'}</span><h2>{match.size} × {match.size} dots <span>· {(match.size-1)**2} boxes</span></h2></div>{active&&<button className="text-link" onClick={()=>setConfirmLeave(value=>!value)} disabled={busy}>{match.status==='waiting'?'Cancel table':'Leave match'}</button>}</div>
     <div className="dots-scoreboard">{match.players.map((player,index)=><div className={`dots-player player-${index} ${match.status==='playing'&&match.board.turn===index?'current':''}`} key={index}><span className="dots-player-mark">{player?player.id==='computer'?<Monitor size={20}/>:initials(player.name):<Users size={20}/>}</span><div><strong>{player?.id===student.id?'You':player?.name??'Open seat'}</strong><small>{player?.id===student.id?student.name:player?'Squares claimed':'A classmate can join'}</small></div><b>{match.board.scores[index]}</b></div>)}</div>
     <div className={`dots-turn ${myTurn?'your-turn':''}`} role="status" aria-live="polite">{match.status==='completed'?<Trophy size={18}/>:match.status==='waiting'?<Users size={18}/>:<span className={`dots-turn-dot player-${match.board.turn}`}/>}<strong>{status}</strong>{busy&&<span className="dots-saving">Saving…</span>}</div>
     {match.status==='waiting'?<div className="dots-waiting"><div className="dots-waiting-art" aria-hidden="true"><i/><i/><i/><i/></div><h3>Your table is open!</h3><p>Ask a classmate to open <strong>Dots &amp; Boxes</strong>, find your name under <strong>Join a classmate</strong>, and select <strong>Join</strong>.</p><small>You can leave this page and come back. Your table stays saved.</small></div>:<><DotsBoard match={match} studentId={student.id} enabled={myTurn&&!busy&&connected} onMove={edge=>void act({command:'move',matchId:match.id,edge,revision:match.revision})}/>{match.size>=6&&<p className="dots-board-scroll-hint">On a small screen, swipe across the board to see every dot.</p>}</>}
     {match.status==='completed'&&<div className="dots-result"><strong>{match.forfeitedBy?'Match ended when a player left.':'Every square is claimed. Nice thinking!'}</strong><p>Final score: {match.board.scores[0]} – {match.board.scores[1]}. {earned>0?`+${earned} avatar coins saved to your account.`:'Your result is saved below.'}</p></div>}
     {confirmLeave&&active&&<div className="dots-leave-confirm"><p>{match.status==='waiting'?'Cancel your open table?':'Leave this match? Your opponent wins by forfeit. Neither player earns coins for a forfeit.'}</p><div><button className="btn small outline" onClick={()=>setConfirmLeave(false)} disabled={busy}>Keep playing</button><button className="btn small" disabled={busy||!connected} onClick={()=>void act({command:'leave',matchId:match.id,revision:match.revision})}>{match.status==='waiting'?'Cancel table':'Leave match'}</button></div></div>}
     <div className="dots-match-footer"><span><Check size={12}/>{saved}</span>{match.status==='playing'&&<span>Close a square → take another turn</span>}</div>
    </section>}
    {!active&&<section className="card dots-setup"><div className="section-heading"><div><h2>{match?'Ready for another round?':'Choose your next challenge.'}</h2><p>A small board for a quick game. A bigger board for a bigger plan.</p></div><Grid2X2 size={23}/></div><fieldset className="dots-fieldset"><legend>Who are you playing?</legend><div className="dots-mode-options"><button className={mode==='computer'?'selected':''} aria-pressed={mode==='computer'} onClick={()=>setMode('computer')}><Monitor size={21}/><strong>Computer</strong><small>Practice at your own pace</small></button><button className={mode==='student'?'selected':''} aria-pressed={mode==='student'} onClick={()=>setMode('student')}><Users size={21}/><strong>A classmate</strong><small>Open a table for a friend</small></button></div></fieldset><fieldset className="dots-fieldset"><legend>Pick a field size <span>dots across × dots down</span></legend><div className="dots-sizes">{DOTS_SIZES.map(value=><button key={value} aria-pressed={size===value} className={size===value?'selected':''} onClick={()=>setSize(value)}><strong>{value} × {value}</strong><small>{(value-1)**2} boxes</small></button>)}</div></fieldset>{mode==='computer'&&<fieldset className="dots-fieldset"><legend>Computer difficulty</legend><div className="dots-difficulties">{(['easy','medium','hard'] as const).map(value=><button key={value} aria-pressed={difficulty===value} className={difficulty===value?'selected':''} onClick={()=>setDifficulty(value)}>{difficultyNames[value]}<small>{value==='easy'?'A friendly start':value==='medium'?'Think a step ahead':'Plan your strategy'}</small></button>)}</div></fieldset>}<button className="btn dots-create" disabled={busy||!connected} onClick={()=>void act({command:'create',mode,size,...(mode==='computer'?{difficulty}:{})})}>{mode==='computer'?<Monitor size={16}/>:<Plus size={16}/>} {busy?'Opening your table…':mode==='computer'?'Play the computer':'Open a classmate table'}<ArrowRight size={14}/></button><p className="dots-practice-note">Finish: 15 coins · Draw: 25 coins each · Win: 35 coins. All earned coins can buy avatar accessories and upgrades.</p></section>}
   </div>
   <aside className="dots-rail">
    <section className="card dots-rules"><span className="eyebrow">HOW TO PLAY</span><h2>Make the last line.</h2><ol><li><span>1</span><p>Take turns connecting two neighboring dots.</p></li><li><span>2</span><p>Draw the fourth side of a square to claim it <strong>and take another turn</strong>.</p></li><li><span>3</span><p>When every square is filled, the player with the most squares wins.</p></li></ol><p className="dots-rules-tip">Watch for chains of squares. One line can change the whole game!</p></section>
    <section className="card dots-lobbies"><div className="dots-rail-heading"><h2>Join a classmate</h2><Users size={18}/></div>{active?<p className="dots-rail-note">Finish or leave your current match before joining another table.</p>:data.lobbies.length?<ul>{data.lobbies.map(lobby=><li key={lobby.id}><div><strong>{lobby.players[0]?.name??'Classmate'}</strong><small>{lobby.size} × {lobby.size} dots · {(lobby.size-1)**2} boxes</small></div><button className="btn small secondary" disabled={busy||!connected} onClick={()=>void act({command:'join',matchId:lobby.id,revision:lobby.revision})} aria-label={`Join ${lobby.players[0]?.name??'classmate'} on a ${lobby.size} by ${lobby.size} dot board`}>Join<ArrowRight size={12}/></button></li>)}</ul>:<div className="dots-no-lobbies"><Users size={27}/><p>No open tables yet.</p><small>Open a classmate table, or ask a friend to create one. New tables appear here automatically.</small></div>}</section>
    <section className="card dots-history"><div className="dots-rail-heading"><h2>Your recent matches</h2><Trophy size={18}/></div>{data.history.length?<details open><summary>{data.history.length} saved result{data.history.length===1?'':'s'}<ChevronDown size={14}/></summary><ul>{data.history.map(item=><li key={item.id}><span className={`dots-result-icon ${item.status==='completed'&&item.players[item.board.winner===1?1:0]?.id===student.id&&item.board.winner!=='draw'?'won':''}`}><Trophy size={15}/></span><div><strong>{resultText(item,student.id)}</strong><p>vs {opponentName(item,student.id)}</p><small>{item.size} × {item.size} dots · {item.board.scores[0]} – {item.board.scores[1]} · {new Date(item.finishedAt??item.updatedAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</small></div></li>)}</ul></details>:<p className="dots-rail-note">Finish a match to start your collection. Your results return every time you sign in.</p>}</section>
   </aside>
  </div>}
 </div>;
}

function DotsBoard({match,studentId,enabled,onMove}:{match:DotsMatch;studentId:string;enabled:boolean;onMove:(edge:number)=>void}){
 const {board,size}=match,padding=24,step=60,extent=(size-1)*step+padding*2;
 const line=(edge:number)=>{const info=dotsEdgeInfo(size,edge),x=padding+info.col*step,y=padding+info.row*step;return {...info,x,y,x2:x+(info.orientation==='h'?step:0),y2:y+(info.orientation==='v'?step:0)}};
 return <div className="dots-board-viewport"><div className="dots-board" style={{minWidth:size>=6?size*52:250,aspectRatio:'1 / 1'}} role="group" aria-label={`${size} by ${size} dots. ${board.scores[0]+board.scores[1]} of ${(size-1)**2} squares claimed.`}>
  <svg viewBox={`0 0 ${extent} ${extent}`} aria-hidden="true" focusable="false">
   {board.boxes.map((owner,index)=>{if(!owner)return null;const player=match.players[owner-1];return <g key={index} className={`dots-square player-${owner-1}`}><rect x={padding+index%(size-1)*step+7} y={padding+Math.floor(index/(size-1))*step+7} width={step-14} height={step-14} rx="8"/><text x={padding+index%(size-1)*step+step/2} y={padding+Math.floor(index/(size-1))*step+step/2+1} dominantBaseline="middle" textAnchor="middle">{player?.id===studentId?'YOU':player?.id==='computer'?'CPU':initials(player?.name??'?')}</text></g>})}
   {board.edges.map((owner,index)=>{const coords=line(index);return <line key={index} x1={coords.x} y1={coords.y} x2={coords.x2} y2={coords.y2} className={`dots-line ${owner?`player-${owner-1}`:'empty'}`}/>})}
   {Array.from({length:size*size},(_,index)=><circle key={index} cx={padding+index%size*step} cy={padding+Math.floor(index/size)*step} r="4.8" className="dots-dot"/>)}
  </svg>
  {board.edges.map((owner,index)=>{const coords=line(index),horizontal=coords.orientation==='h',style:CSSProperties={left:`${(coords.x+coords.x2)/2/extent*100}%`,top:`${(coords.y+coords.y2)/2/extent*100}%`,width:horizontal?`calc(${step/extent*100}% - 12px)`:'28px',height:horizontal?'28px':`calc(${step/extent*100}% - 12px)`};return <button key={index} type="button" className={`dots-edge-target ${horizontal?'horizontal':'vertical'}`} style={style} disabled={!enabled||!!owner} onClick={()=>onMove(index)} aria-label={`${horizontal?'Horizontal':'Vertical'} line, row ${coords.row+1}, column ${coords.col+1}${owner?`, claimed by ${match.players[owner-1]?.name??'opponent'}`:''}`}><span/></button>})}
 </div></div>;
}
