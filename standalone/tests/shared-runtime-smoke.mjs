/** Validate a no-stop update: old and new EXEs share only an isolated classroom. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const previous=path.resolve(process.argv[2]||path.join(project,'..','DeGolyer-Sudoku-Server.exe'));
const updated=path.resolve(process.argv[3]||path.join(project,'..','DeGolyer-Sudoku-Server-Update.exe'));
mkdirSync(path.join(project,'outputs'),{recursive:true});
const fixture=mkdtempSync(path.join(project,'outputs','shared runtime '));
const dataDir=path.join(fixture,'Shared SudokuData'),children=[];let log='';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function start(executable){
  const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
  const origin=`http://127.0.0.1:${port}`;
  const child=spawn(executable,['--offline','--no-open','--port',String(port),'--host','127.0.0.1','--data-dir',dataDir],{cwd:fixture,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});children.push(child);
  child.stdout.on('data',chunk=>log+=chunk);child.stderr.on('data',chunk=>log+=chunk);
  let error;child.once('error',value=>error=value);
  for(let i=0;i<150;i++){
    if(error)throw error;assert.equal(child.exitCode,null);
    try{if((await fetch(origin+'/health',{signal:AbortSignal.timeout(500)})).ok)return origin;}catch{}
    await sleep(100);
  }
  throw new Error('Fixture did not start.');
}
let studentCookie='';
async function request(origin,payload,teacher=false,allowError=false){
  const response=await fetch(origin+(teacher?'/teacher/api/game':'/api/game'),{method:payload?'POST':'GET',headers:{origin,...(payload?{'content-type':'application/json'}:{}),...(studentCookie&&!teacher?{cookie:studentCookie}:{})},body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(10000)});
  const cookie=response.headers.getSetCookie().find(value=>value.startsWith('dg_student='));if(cookie)studentCookie=cookie.split(';')[0];
  const data=await response.json();if(!allowError)assert.ok(response.ok&&!data.error,`${response.status}: ${JSON.stringify(data).slice(0,500)}`);
  return {status:response.status,data};
}
try{
  const oldOrigin=await start(previous);
  await request(oldOrigin,{action:'setup',name:'Shared isolated room',teacherName:'Test teacher'},true);
  const original=(await request(oldOrigin,{action:'register',name:'Shared test',pin:'4286'})).data.student;
  const first=(await request(oldOrigin,{action:'start',levelId:'mini'})).data.game;
  // Apply only the additive Dots migration while the old process stays open.
  const newOrigin=await start(updated);
  assert.equal((await request(newOrigin)).data.student.id,original.id);
  assert.equal((await request(newOrigin)).data.game.id,first.id);
  const dots=(await request(newOrigin,{action:'dots',command:'create',mode:'computer',difficulty:'hard',size:4})).data.dots.match;
  const cell=first.puzzle.findIndex(value=>!value);
  const note=(await request(oldOrigin,{action:'note',index:cell,value:1,gameId:first.id,revision:first.revision})).data.game;
  assert.deepEqual((await request(newOrigin)).data.game.notes,note.notes);
  const moved=(await request(newOrigin,{action:'dots',command:'move',matchId:dots.id,revision:dots.revision,edge:0})).data.dots.match;
  assert.ok(moved.board.edges.some(Boolean));
  assert.equal((await request(oldOrigin)).data.student.coins,original.coins);
  const changes=await Promise.all([oldOrigin,newOrigin].map((origin,index)=>request(origin,{action:'note',index:cell,value:index+2,gameId:note.id,revision:note.revision},false,true)));
  assert.equal(changes.filter(result=>result.status===200).length,1,'Both server versions must honor the same optimistic revision.');
  const oldState=(await request(oldOrigin)).data,newState=(await request(newOrigin)).data;
  for(const key of ['id','notes','board','revision'])assert.deepEqual(oldState.game[key],newState.game[key]);
  for(const key of ['id','coins','totalSolved','blockAvatar','awards'])assert.deepEqual(oldState.student[key],newState.student[key]);
  assert.equal((await request(newOrigin,{action:'dots',command:'state'})).data.dots.match.id,dots.id);
  console.log('PASS old server stays online while the updated EXE shares student login, puzzles and avatar rewards; cross-process revisions reject conflicting writes.');
  writeFileSync(path.join(fixture,'verification.json'),JSON.stringify({passed:true,isolated:true,concurrentServers:true,sameStudent:true,sameSavedPuzzle:true,additiveMigration:true,optimisticConcurrency:true},null,2));
}finally{
  for(const child of children.reverse())if(child.exitCode===null){child.kill('SIGTERM');await Promise.race([new Promise(resolve=>child.once('exit',resolve)),sleep(3000)]);if(child.exitCode===null)child.kill('SIGKILL');}
  writeFileSync(path.join(fixture,'server.log'),log);
}
