/** End-to-end multiplayer, computer, reconnect and restart checks on isolated EXE data. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const executable=path.resolve(process.argv[2]||path.join(project,'..','DeGolyer-Sudoku-Server-Update.exe'));
mkdirSync(path.join(project,'outputs'),{recursive:true});
const fixture=mkdtempSync(path.join(project,'outputs','dots smoke '));
const dataDir=path.join(fixture,'Saved classroom');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
const origin=`http://127.0.0.1:${port}`;
let child,log='';
async function start(){
  child=spawn(executable,['--offline','--no-open','--host','127.0.0.1','--port',String(port),'--data-dir',dataDir],{cwd:fixture,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',chunk=>log+=chunk);child.stderr.on('data',chunk=>log+=chunk);
  let failure;child.once('error',error=>failure=error);
  for(let attempt=0;attempt<150;attempt++){
    if(failure)throw failure;
    assert.equal(child.exitCode,null,'Fixture server must stay running.');
    try{if((await fetch(origin+'/health',{signal:AbortSignal.timeout(500)})).ok)return;}catch{}
    await sleep(100);
  }
  throw new Error('Fixture server did not become ready: '+log.slice(-2000));
}
async function stop(){
  if(!child||child.exitCode!==null)return;
  const current=child;current.kill('SIGTERM');
  await Promise.race([new Promise(resolve=>current.once('exit',resolve)),sleep(3000)]);
  if(current.exitCode===null)current.kill('SIGKILL');
}
function device(teacher=false){
  const cookies=new Map();
  return async(payload,allowError=false)=>{
    const headers={origin};if(payload)headers['content-type']='application/json';
    if(cookies.size)headers.cookie=[...cookies].map(([key,value])=>key+'='+value).join('; ');
    const response=await fetch(origin+(teacher?'/teacher/api/game':'/api/game'),{method:payload?'POST':'GET',headers,body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(15000)});
    for(const cookie of response.headers.getSetCookie()){const pair=cookie.split(';')[0],separator=pair.indexOf('=');cookies.set(pair.slice(0,separator),pair.slice(separator+1));}
    const data=await response.json();
    if(!allowError)assert.ok(response.ok&&!data.error,`${payload?.command||payload?.action||'state'} (${response.status}): ${JSON.stringify(data).slice(0,500)}`);
    return {status:response.status,data};
  };
}
const dots=async(client,command,fields={},allowError=false)=>client({action:'dots',command,...fields},allowError);
const getDots=async client=>(await dots(client,'state')).data.dots;
const create=async(client,fields)=>(await dots(client,'create',fields)).data.dots.match;
const move=async(client,match,edge)=>(await dots(client,'move',{matchId:match.id,revision:match.revision,edge})).data.dots.match;
const leave=async(client,match)=>dots(client,'leave',{matchId:match.id,revision:match.revision});
const pass=message=>console.log('PASS '+message);
const earned=new Map();
function countRewards(match){
  if(match.status!=='completed'||match.forfeitedBy)return;
  match.players.forEach((player,index)=>{
    if(player&&player.id!=='computer')earned.set(player.id,(earned.get(player.id)||0)+(match.board.winner==='draw'?25:match.board.winner===index?35:15));
  });
}
function checkBoard(board){
  assert.equal(board.edges.length,2*board.size*(board.size-1));
  assert.equal(board.boxes.length,(board.size-1)**2);
  assert.equal(board.scores[0],board.boxes.filter(owner=>owner===1).length);
  assert.equal(board.scores[1],board.boxes.filter(owner=>owner===2).length);
}
try{
  await start();
  const teacher=device(true),anonymous=device();
  await teacher({action:'setup',name:'Dots isolated classroom',teacherName:'Test teacher'});
  assert.equal((await dots(anonymous,'state',{},true)).status,401);
  const clients=[device(),device(),device()];const identities=[];
  for(let index=0;index<clients.length;index++){
    const result=await clients[index]({action:'register',name:`Dots test ${index+1}`,pin:'4286'});
    identities.push(result.data.student);
  }
  const [a,b,c]=clients;
  await a({action:'start',levelId:'mini'});const savedPuzzle=(await a()).data.game;
  assert.ok(savedPuzzle);
  const initialStudents=(await teacher()).data.dashboard.students;
  for(const size of [3,4,5,6,8]){
    const difficulty=size===3?'easy':size===4?'medium':'hard';
    let match=await create(a,{mode:'computer',size,difficulty});
    assert.equal(match.size,size);assert.equal(match.mode,'computer');assert.equal(match.difficulty,difficulty);checkBoard(match.board);
    assert.equal(match.players[0].id,identities[0].id);
    const bad=await dots(a,'move',{matchId:match.id,revision:match.revision,edge:-1},true);assert.ok(bad.status>=400);
    let rounds=0;
    while(match.status==='playing'){
      assert.equal(match.board.turn,0,'Computer must finish its entire extra-turn sequence before returning.');
      match=await move(a,match,match.board.edges.indexOf(0));checkBoard(match.board);
      assert.ok(++rounds<=2*size*(size-1),'A game must finish in a bounded number of turns.');
    }
    assert.equal(match.status,'completed');assert.equal(match.board.scores[0]+match.board.scores[1],(size-1)**2);
    countRewards(match);
    assert.ok((await getDots(a)).history.some(item=>item.id===match.id));
  }
  pass('All five field sizes complete against Easy, Medium and Hard with valid saved results.');

  let match=await create(a,{mode:'student',size:4});assert.equal(match.status,'waiting');
  assert.ok((await getDots(b)).lobbies.some(item=>item.id===match.id));
  const self=await dots(a,'join',{matchId:match.id,revision:match.revision},true);assert.ok(self.status>=400);
  const joins=await Promise.all([dots(b,'join',{matchId:match.id,revision:match.revision},true),dots(c,'join',{matchId:match.id,revision:match.revision},true)]);
  assert.equal(joins.filter(result=>result.status===200).length,1,'Exactly one student may claim the open seat.');
  const opponent=joins[0].status===200?b:c,outsider=opponent===b?c:b;
  match=(await getDots(a)).match;assert.equal(match.status,'playing');
  assert.equal((await getDots(outsider)).history.some(item=>item.id===match.id),false);
  const forbidden=await dots(outsider,'move',{matchId:match.id,revision:match.revision,edge:0},true);assert.ok(forbidden.status>=400);
  const wrongTurn=await dots(opponent,'move',{matchId:match.id,revision:match.revision,edge:0},true);assert.ok(wrongTurn.status>=400);
  const simultaneous=await Promise.all([0,1].map(edge=>dots(a,'move',{matchId:match.id,revision:match.revision,edge},true)));
  assert.equal(simultaneous.filter(result=>result.status===200).length,1,'A revision accepts only one simultaneous move.');
  let current=(await getDots(a)).match;assert.equal(current.board.edges.filter(Boolean).length,1);
  const stale=await dots(opponent,'move',{matchId:match.id,revision:match.revision,edge:2},true);assert.ok(stale.status>=400);
  match=current;
  pass('Student lobby joins, private match authorization, turn validation and concurrent revisions.');

  const beforeRestart=structuredClone(match);
  await stop();await start();
  match=(await getDots(a)).match;
  assert.deepEqual(match,beforeRestart,'A server restart must restore the exact multiplayer position.');
  assert.deepEqual((await getDots(opponent)).match,match,'Both devices must reconnect to the same match.');
  let extraTurnObserved=false;
  while(match.status==='playing'){
    const before=match.board,actor=before.turn===0?a:opponent;
    match=await move(actor,match,before.edges.indexOf(0));checkBoard(match.board);
    const scored=match.board.scores[0]+match.board.scores[1]>before.scores[0]+before.scores[1];
    if(scored&&match.status==='playing'){assert.equal(match.board.turn,before.turn);extraTurnObserved=true;}
    else if(!scored&&match.status==='playing')assert.notEqual(match.board.turn,before.turn);
  }
  assert.ok(extraTurnObserved,'Square completion must grant another turn.');
  assert.equal(match.board.scores[0]+match.board.scores[1],9);
  countRewards(match);
  assert.ok((await getDots(opponent)).history.some(item=>item.id===match.id));
  pass('Completed squares, extra turns, score totals and saved results survive a server restart.');

  let waiting=await create(a,{mode:'student',size:3});await leave(a,waiting);
  assert.equal((await getDots(b)).lobbies.some(item=>item.id===waiting.id),false);
  let forfeited=await create(a,{mode:'student',size:3});
  forfeited=(await dots(opponent,'join',{matchId:forfeited.id,revision:forfeited.revision})).data.dots.match;
  await leave(a,forfeited);
  const ended=(await getDots(opponent)).match;
  assert.ok(!ended||!['waiting','playing'].includes(ended.status),'Leaving must free both students from the active match.');
  assert.ok((await getDots(opponent)).history.some(item=>item.id===forfeited.id));
  pass('Waiting tables can be cancelled and active matches can be forfeited.');

  const afterStudents=(await teacher()).data.dashboard.students;
  for(const before of initialStudents){
    const after=afterStudents.find(item=>item.id===before.id);
    assert.equal(after.coins,before.coins+(earned.get(before.id)||0),'Each completed match rewards every human exactly once.');
    for(const key of ['totalSolved','streak','blockAvatar','awards','best'])assert.deepEqual(after[key],before[key],`Dots must not alter Sudoku ${key}.`);
  }
  const afterPuzzle=(await a()).data.game;
  for(const key of ['id','board','notes','revision','status'])assert.deepEqual(afterPuzzle[key],savedPuzzle[key],'Dots must preserve the saved Sudoku puzzle.');
  pass('Dots rewards both players once; Sudoku puzzles, awards and avatar inventory remain intact.');
  writeFileSync(path.join(fixture,'verification.json'),JSON.stringify({passed:true,sizes:[3,4,5,6,8],difficulties:['easy','medium','hard'],multiplayer:true,concurrentJoin:true,concurrentMove:true,restart:true,sudokuPreserved:true},null,2));
}finally{
  await stop();writeFileSync(path.join(fixture,'server.log'),log);
}
