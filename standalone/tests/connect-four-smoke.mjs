/** Packaged game, shared coins, purchases, and restart checks using isolated data only. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const executable=path.resolve(process.argv[2]||path.join(project,'..','DeGolyer-Sudoku-Server-Update.exe'));
mkdirSync(path.join(project,'outputs'),{recursive:true});
const fixture=mkdtempSync(path.join(project,'outputs','connect four smoke '));
const dataDir=path.join(fixture,'Saved classroom');
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
const origin=`http://127.0.0.1:${port}`;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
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
const game=async(client,command,fields={},allowError=false)=>client({action:'connect-four',command,...fields},allowError);
const state=async client=>(await game(client,'state')).data.connectFour;
const create=async(client,mode='student',difficulty='easy')=>(await game(client,'create',{mode,...(mode==='computer'?{difficulty}:{})})).data.connectFour.match;
const change=(match,extra={})=>({matchId:match.id,revision:match.revision,...extra});
const move=async(client,match,column)=>(await game(client,'move',change(match,{column}))).data.connectFour.match;
const pass=message=>console.log('PASS '+message);
try{
  await start();
  const teacher=device(true),anonymous=device(),a=device(),b=device(),outsider=device();
  await teacher({action:'setup',name:'Games isolated classroom',teacherName:'Test teacher'});
  assert.equal((await game(anonymous,'state',{},true)).status,401);
  await a({action:'register',name:'Connect test one',pin:'4286'});
  await b({action:'register',name:'Connect test two',pin:'4286'});
  await outsider({action:'register',name:'Connect outsider',pin:'4286'});
  await a({action:'start',levelId:'mini'});const savedPuzzle=(await a()).data.game;
  const original=(await a()).data.student;
  assert.equal(original.coins,0);
  assert.equal((await a({action:'avatarBuy',itemId:'cap-ocean'},true)).status,409,'Purchases need real coins.');

  let match=await create(a);
  assert.ok((await state(b)).lobbies.some(item=>item.id===match.id));
  match=(await game(b,'join',change(match))).data.connectFour.match;
  assert.equal((await game(outsider,'move',change(match,{column:0}),true)).status,403);
  assert.equal((await game(b,'move',change(match,{column:0}),true)).status,400);
  const first=structuredClone(match);
  const raced=await Promise.all([game(a,'move',change(first,{column:0}),true),game(a,'move',change(first,{column:1}),true)]);
  assert.equal(raced.filter(result=>result.status===200).length,1);
  match=(await state(a)).match;
  assert.equal(match.board.cells.filter(Boolean).length,1);
  const saved=structuredClone(match);
  await stop();await start();
  assert.deepEqual((await state(a)).match,saved,'Saved moves survive server restart.');
  assert.deepEqual((await state(b)).match,saved,'Both players rejoin the same saved board.');
  await game(a,'leave',change(match));
  assert.equal((await a()).data.student.coins,0,'Forfeits do not mint coins.');
  assert.equal((await b()).data.student.coins,0);
  pass('Authenticated classmates, revision races, saved matches, and reward-free forfeits.');

  for(let round=0;round<6;round++){
    match=await create(a);
    match=(await game(b,'join',change(match))).data.connectFour.match;
    let finalRequest;
    for(const column of [0,1,0,1,0,1,0]){
      const actor=match.board.turn===0?a:b;
      finalRequest=change(match,{column});
      match=await move(actor,match,column);
    }
    assert.equal(match.status,'completed');assert.equal(match.board.winner,0);
    assert.equal(match.board.winningCells.length,4);
    assert.equal((await state(a)).coins,35*(round+1));
    assert.equal((await state(b)).coins,15*(round+1),'Losing classmates also earn coins.');
    assert.equal((await game(a,'move',finalRequest,true)).status,409,'A retried final move cannot pay twice.');
    await Promise.all([state(a),state(b),state(a)]);
    assert.equal((await a()).data.student.coins,35*(round+1));
    assert.equal((await b()).data.student.coins,15*(round+1));
  }
  assert.equal((await state(outsider)).history.length,0,'Finished matches remain private to their players.');
  pass('Six completed matches pay both students exactly once, including after retries and polling.');

  let profile=(await a({action:'avatarBuy',itemId:'cap-ocean'})).data.student;
  assert.equal(profile.coins,60);assert.ok(profile.blockAvatar.owned.includes('cap-ocean'));
  profile=(await a({action:'avatar',color:'mint',face:'cool',accessory:'cap-ocean'})).data.student;
  assert.equal(profile.blockAvatar.accessory,'cap-ocean');
  assert.equal((await a({action:'avatarBuy',itemId:'cap-ocean'},true)).status,409,'Owned accessories cannot charge again.');
  profile=(await a({action:'avatarUpgrade'})).data.student;
  assert.equal(profile.coins,30);assert.equal(profile.blockAvatar.level,2);
  const guest=(await b({action:'avatarUpgrade'})).data.student;
  assert.equal(guest.coins,60);assert.equal(guest.blockAvatar.level,2,'Participation coins can buy upgrades too.');
  pass('Coins earned in Connect Four purchase and equip new cosmetics and upgrade both players.');

  for(const difficulty of ['easy','medium','hard']){
    match=await create(a,'computer',difficulty);
    match=await move(a,match,3);
    assert.equal(match.board.cells.filter(Boolean).length,2);
    assert.equal(match.board.turn,0,'Computer replies before returning the board.');
    assert.equal(match.difficulty,difficulty);
    await game(a,'leave',change(match));
  }
  const afterPuzzle=(await a()).data.game;
  for(const key of ['id','board','notes','revision','status'])assert.deepEqual(afterPuzzle[key],savedPuzzle[key]);
  assert.equal((await a()).data.student.totalSolved,original.totalSolved,'Connect Four does not fabricate Sudoku results.');
  await stop();await start();
  profile=(await a()).data.student;
  assert.equal(profile.coins,30);assert.equal(profile.blockAvatar.accessory,'cap-ocean');assert.equal(profile.blockAvatar.level,2);
  assert.ok(profile.blockAvatar.owned.includes('cap-ocean'));
  assert.equal((await state(a)).history.filter(item=>item.status==='completed'&&!item.forfeitedBy).length,6);
  pass('Computer difficulties, shared wallet, new inventory, and history survive restart while Sudoku stays saved.');
  writeFileSync(path.join(fixture,'verification.json'),JSON.stringify({passed:true,multiplayer:true,computerDifficulties:3,concurrency:true,restart:true,sharedWallet:true,bothPlayersRewarded:true,purchase:'cap-ocean',sudokuPreserved:true},null,2));
}finally{
  await stop();writeFileSync(path.join(fixture,'server.log'),log);
}
