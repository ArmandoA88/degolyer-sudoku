import assert from 'node:assert/strict';
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {LocalDatabase} from '../standalone/db';
import {connectFourAction,connectFourState} from '../lib/server-connect-four';
import type {ConnectFourMatch} from '../lib/connect-four-types';

const migrations=readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort().map(name=>({name,sql:readFileSync(path.join('drizzle',name),'utf8')}));
const learners=Array.from({length:5},(_,i)=>({id:`four-student-${i}`,name:`Student ${i}`}));
function fixture(t:{after:(fn:()=>void)=>void}){
  const directory=mkdtempSync(path.join(tmpdir(),'sudoku-four-tests-')),filename=path.join(directory,'classroom.sqlite');
  let local=new LocalDatabase(filename,migrations);
  learners.forEach((learner,i)=>local.sqlite.prepare('INSERT INTO students(id,classroom_id,code,pin_hash,name,avatar,theme,level_id,goal,coins,total_solved) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(learner.id,i===4?'other':'main',learner.id,'saved:pin-hash',learner.name,'buddy','navy','mini',3,500,8));
  t.after(()=>{local.close();rmSync(directory,{recursive:true,force:true});});
  return {
    call:(student:number,input:Record<string,unknown>,classroom=student===4?'other':'main')=>connectFourAction(local as unknown as D1Database,classroom,learners[student],input),
    state:(student:number,classroom=student===4?'other':'main')=>connectFourState(local as unknown as D1Database,classroom,learners[student].id),
    restart:()=>{local.close();local=new LocalDatabase(filename,migrations);},raw:()=>local.sqlite,
  };
}
const change=(command:string,match:ConnectFourMatch,extra:Record<string,unknown>={})=>({command,matchId:match.id,revision:match.revision,...extra});
const create={command:'create',mode:'student'};
async function joined(f:ReturnType<typeof fixture>){const host=(await f.call(0,create)).match!;return (await f.call(1,change('join',host))).match!;}

test('classmates finish a saved round and both receive shared coins exactly once',async t=>{
  const f=fixture(t);let match=await joined(f);
  const columns=[0,1,0,1,0,1,0];let previous=match;
  for(const column of columns){previous=match;match=(await f.call(match.board.turn,change('move',match,{column,rewards:[9999,9999]}))).match!;}
  assert.equal(match.board.winner,0);assert.deepEqual(match.rewards,[35,15]);assert.equal((await f.state(0)).coins,535);assert.equal((await f.state(1)).coins,515);
  assert.equal(f.raw().prepare('SELECT COUNT(*) AS count FROM game_rewards').get()?.count,2);
  await assert.rejects(f.call(0,change('move',previous,{column:0})),{status:409});
  await assert.rejects(f.call(0,change('move',match,{column:2})),{status:409});
  for(let index=0;index<3;index++)assert.equal((await f.call(0,{command:'state'})).coins,535);
  f.restart();assert.equal((await f.state(1)).coins,515);assert.deepEqual((await f.state(0)).match,match);
  assert.equal(f.raw().prepare('SELECT total_solved FROM students WHERE id=?').get(learners[0].id)?.total_solved,8);
  assert.equal(f.raw().prepare('SELECT COUNT(*) AS count FROM records').get()?.count,0);
});
test('coin write failure rolls back the final move and a retry awards both players once',async t=>{
  const f=fixture(t);let match=await joined(f);
  for(const column of [0,1,0,1,0,1])match=(await f.call(match.board.turn,change('move',match,{column}))).match!;
  f.raw().exec("CREATE TRIGGER fail_reward BEFORE INSERT ON game_rewards WHEN NEW.student_id='four-student-1' BEGIN SELECT RAISE(ABORT,'temporary reward failure'); END");
  await assert.rejects(f.call(0,change('move',match,{column:0})),/temporary reward failure/);
  assert.deepEqual((await f.state(0)).match,match);assert.equal((await f.state(0)).coins,500);assert.equal((await f.state(1)).coins,500);
  f.raw().exec('DROP TRIGGER fail_reward');
  const final=(await f.call(0,change('move',match,{column:0}))).match!;
  assert.equal(final.status,'completed');assert.equal((await f.state(0)).coins,535);assert.equal((await f.state(1)).coins,515);
});
test('a naturally completed draw credits both human wallets with the draw bonus',async t=>{
  const f=fixture(t),match=await joined(f);
  match.board.cells=Array.from({length:6},(_,row)=>Array.from({length:7},(_,column)=>((Math.floor(column/2)+row)%2)+1)).flat();
  match.board.cells[0]=0;match.board.turn=0;
  f.raw().prepare('UPDATE connect_four_matches SET data=? WHERE id=?').run(JSON.stringify(match),match.id);
  const finished=(await f.call(0,change('move',match,{column:0}))).match!;
  assert.equal(finished.board.winner,'draw');assert.deepEqual(finished.rewards,[25,25]);
  assert.equal((await f.state(0)).coins,525);assert.equal((await f.state(1)).coins,525);
});
test('lobby and move concurrency guards keep a single seat and preserve an authoritative round',async t=>{
  const f=fixture(t);
  const creates=await Promise.allSettled([f.call(0,create),f.call(0,create)]);assert.equal(creates.filter(result=>result.status==='fulfilled').length,1);
  const host=(await f.state(0)).match!;
  const joins=await Promise.allSettled([f.call(1,change('join',host)),f.call(2,change('join',host))]);assert.equal(joins.filter(result=>result.status==='fulfilled').length,1);
  const match=(await f.state(0)).match!;
  const moves=await Promise.allSettled([f.call(0,change('move',match,{column:0})),f.call(0,change('move',match,{column:1}))]);assert.equal(moves.filter(result=>result.status==='fulfilled').length,1);
  assert.equal((await f.state(0)).match?.board.cells.filter(Boolean).length,1);
  await assert.rejects(f.call(0,create),{status:409});
});
test('outsiders cannot join, inspect, or modify another classroom match',async t=>{
  const f=fixture(t),host=(await f.call(0,create)).match!;
  assert.equal((await f.state(1)).lobbies[0].id,host.id);assert.equal((await f.state(4)).lobbies.length,0);
  await assert.rejects(f.call(4,change('join',host)),{status:404});
  const match=(await f.call(1,change('join',host))).match!;
  assert.equal((await f.state(2)).match,null);
  await assert.rejects(f.call(2,change('move',match,{column:0})),{status:403});await assert.rejects(f.call(2,change('leave',match)),{status:403});
  assert.equal((await f.state(2)).history.length,0);
});
test('cancellation and forfeits do not award coins',async t=>{
  const f=fixture(t),waiting=(await f.call(0,create)).match!;
  assert.equal((await f.call(0,change('leave',waiting))).match?.status,'cancelled');
  const match=await joined(f),finished=(await f.call(1,change('leave',match))).match!;
  assert.equal(finished.board.winner,0);assert.equal(finished.forfeitedBy,learners[1].id);assert.deepEqual(finished.rewards,[0,0]);
  assert.equal((await f.state(0)).coins,500);assert.equal((await f.state(1)).coins,500);assert.equal(f.raw().prepare('SELECT COUNT(*) AS count FROM game_rewards').get()?.count,0);
});
test('computer responds server-side, only the human earns coins, and input cannot forge results',async t=>{
  const f=fixture(t);
  for(const difficulty of [undefined,[], 'impossible'])await assert.rejects(f.call(0,{command:'create',mode:'computer',difficulty}),{status:400});
  let match=(await f.call(0,{command:'create',mode:'computer',difficulty:'medium',coins:9999})).match!;
  while(match.status==='playing'){
    const column=match.board.cells.findIndex(cell=>!cell);
    const legal=column%7;
    match=(await f.call(0,change('move',match,{column:legal,board:{winner:0}}))).match!;
  }
  const reward=match.board.winner==='draw'?25:match.board.winner===0?35:15;
  assert.deepEqual(match.rewards,[reward,0]);assert.equal((await f.state(0)).coins,500+reward);assert.equal(f.raw().prepare('SELECT COUNT(*) AS count FROM game_rewards').get()?.count,1);
});
test('malformed moves and stale revisions never change a saved match',async t=>{
  const f=fixture(t),match=(await f.call(0,{command:'create',mode:'computer',difficulty:'easy'})).match!;
  for(const revision of [undefined,-1,0.5,'0'])await assert.rejects(f.call(0,{command:'move',matchId:match.id,revision,column:0}),{status:409});
  for(const column of [-1,7,'0',0.5])await assert.rejects(f.call(0,change('move',match,{column})),{status:400});
  await assert.rejects(f.call(0,{command:'move',matchId:[],revision:0,column:0}),{status:400});
  assert.deepEqual((await f.state(0)).match,match);
});
