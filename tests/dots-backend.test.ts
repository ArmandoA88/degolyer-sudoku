import assert from 'node:assert/strict';
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {LocalDatabase} from '../standalone/db';
import {dotsAction,dotsState,DotsApiError} from '../lib/server-dots';
import type {DotsMatch} from '../lib/dots-types';

const migrations=readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort().map(name=>({name,sql:readFileSync(path.join('drizzle',name),'utf8')}));
const learners=Array.from({length:6},(_,i)=>({id:`student-${i}`,name:`Student ${i}`}));
function fixture(t:{after:(fn:()=>void)=>void}){
  const dir=mkdtempSync(path.join(tmpdir(),'sudoku-dots-tests-')),filename=path.join(dir,'classroom.sqlite');
  let local=new LocalDatabase(filename,migrations);
  for(const [i,learner] of learners.entries())local.sqlite.prepare('INSERT INTO students(id,classroom_id,code,pin_hash,name,avatar,theme,level_id,goal,coins,total_solved) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(learner.id,i===5?'other':'main',learner.id,'saved:pin-hash',learner.name,'buddy','navy','mini',3,500,8);
  t.after(()=>{local.close();rmSync(dir,{recursive:true,force:true});});
  const database=()=>local as unknown as D1Database;
  return {
    call:(student:number,input:Record<string,unknown>,classroom=student===5?'other':'main')=>dotsAction(database(),classroom,learners[student],input),
    state:(student:number,classroom=student===5?'other':'main')=>dotsState(database(),classroom,learners[student].id),
    restart:()=>{local.close();local=new LocalDatabase(filename,migrations);},
    raw:()=>local.sqlite,
  };
}
const create={command:'create',mode:'student',size:3};
const change=(command:string,match:DotsMatch,extra:Record<string,unknown>={})=>({command,matchId:match.id,revision:match.revision,...extra});
const apiError=(status:number)=>({status});

test('computer games respond server-side, finish with saved scores, and award shared avatar coins',async t=>{
  const f=fixture(t);
  await assert.rejects(f.call(0,{command:'create',mode:'computer',size:3,difficulty:['easy']}),apiError(400));
  await assert.rejects(f.call(0,{command:'create',mode:'computer',size:99,difficulty:'easy'}),apiError(400));
  let match=(await f.call(0,{command:'create',mode:'computer',size:3,difficulty:'hard'})).match!;
  assert.equal(match.players[1]?.id,'computer');assert.equal(match.board.turn,0);
  const first=match;
  match=(await f.call(0,change('move',match,{edge:0}))).match!;
  assert.equal(match.board.turn,0);assert.equal(match.board.edges.filter(Boolean).length,2);
  await assert.rejects(f.call(0,change('move',first,{edge:1})),apiError(409));
  await assert.rejects(f.call(0,change('move',match,{edge:0})),apiError(400));
  while(match.status==='playing')match=(await f.call(0,change('move',match,{edge:match.board.edges.indexOf(0)}))).match!;
  assert.equal(match.status,'completed');assert.equal(match.board.scores[0]+match.board.scores[1],4);
  assert.ok(match.finishedAt);assert.equal((await f.state(0)).history[0].id,match.id);
  const earned=match.board.winner==='draw'?25:match.board.winner===0?35:15;
  assert.equal(f.raw().prepare('SELECT coins FROM students WHERE id=?').get(learners[0].id)?.coins,500+earned);
  assert.deepEqual(match.rewards,[earned,0]);
  assert.equal(f.raw().prepare('SELECT total_solved FROM students WHERE id=?').get(learners[0].id)?.total_solved,8);
  assert.equal(f.raw().prepare('SELECT COUNT(*) AS total FROM records').get()?.total,0);
});

test('classmates join their own classroom lobby, while outsiders and other students cannot play or inspect finished boards',async t=>{
  const f=fixture(t),host=(await f.call(0,create)).match!;
  assert.equal(host.status,'waiting');assert.equal((await f.state(1)).lobbies[0].id,host.id);
  assert.equal((await f.state(5)).lobbies.length,0);
  await assert.rejects(f.call(0,change('join',host)),apiError(400));
  await assert.rejects(f.call(5,change('join',host)),apiError(404));
  let match=(await f.call(1,change('join',host))).match!;
  assert.equal(match.players[1]?.id,learners[1].id);assert.equal(match.status,'playing');
  assert.equal((await f.state(2)).match,null);assert.equal((await f.state(2)).lobbies.length,0);
  await assert.rejects(f.call(2,change('move',match,{edge:0})),apiError(403));
  await assert.rejects(f.call(2,change('leave',match)),apiError(403));
  await assert.rejects(f.call(1,change('move',match,{edge:0})),apiError(400));
  match=(await f.call(0,change('move',match,{edge:0}))).match!;
  assert.equal((await f.state(1)).match?.board.edges[0],1);
  match=(await f.call(1,change('leave',match))).match!;
  assert.equal(match.status,'completed');assert.equal(match.board.winner,0);assert.equal(match.forfeitedBy,learners[1].id);
  assert.equal((await f.state(2)).history.length,0);assert.equal((await f.state(0)).history.length,1);
});

test('atomic create and join guards permit one active match per learner and one guest per table',async t=>{
  const f=fixture(t);
  const creates=await Promise.allSettled([f.call(0,create),f.call(0,create)]);
  assert.equal(creates.filter(result=>result.status==='fulfilled').length,1);
  const host=(await f.state(0)).match!;
  const joins=await Promise.allSettled([f.call(1,change('join',host)),f.call(2,change('join',host))]);
  assert.equal(joins.filter(result=>result.status==='fulfilled').length,1);
  const match=(await f.state(0)).match!;
  assert.ok([learners[1].id,learners[2].id].includes(match.players[1]!.id));
  await assert.rejects(f.call(0,create),apiError(409));
  const otherHost=(await f.call(3,create)).match!;
  const guest=match.players[1]!.id===learners[1].id?1:2;
  await assert.rejects(f.call(guest,change('join',otherHost)),apiError(409));
  assert.equal((await f.state(3)).match?.status,'waiting');
});

test('a learner racing to join two tables takes exactly one seat; move CAS rejects a competing tab',async t=>{
  const f=fixture(t),a=(await f.call(0,create)).match!,b=(await f.call(1,create)).match!;
  const joins=await Promise.allSettled([f.call(2,change('join',a)),f.call(2,change('join',b))]);
  assert.equal(joins.filter(result=>result.status==='fulfilled').length,1);
  const match=(await f.state(2)).match!,host=match.players[0]!.id===learners[0].id?0:1;
  const moves=await Promise.allSettled([f.call(host,change('move',match,{edge:0})),f.call(host,change('move',match,{edge:1}))]);
  assert.equal(moves.filter(result=>result.status==='fulfilled').length,1);
  assert.equal((await f.state(2)).match?.board.edges.filter(Boolean).length,1);
});

test('waiting tables cancel cleanly and active boards, history, and legacy student rows survive restart',async t=>{
  const f=fixture(t),oldStudents=f.raw().prepare('SELECT id,pin_hash,coins,total_solved,awards,block_avatar FROM students ORDER BY id').all();
  const cancelled=(await f.call(0,create)).match!;
  await f.call(0,change('leave',cancelled));
  assert.equal((await f.state(0)).match?.status,'cancelled');
  assert.equal((await f.state(1)).lobbies.length,0);
  let match=(await f.call(0,{...create,size:8})).match!;
  match=(await f.call(1,change('join',match))).match!;
  match=(await f.call(0,change('move',match,{edge:0}))).match!;
  f.restart();
  assert.deepEqual((await f.state(0)).match,match);
  assert.deepEqual((await f.state(1)).match,match);
  assert.equal((await f.state(0)).history[0].status,'cancelled');
  assert.deepEqual(f.raw().prepare('SELECT id,pin_hash,coins,total_solved,awards,block_avatar FROM students ORDER BY id').all(),oldStudents);
  match=(await f.call(1,change('move',match,{edge:1}))).match!;
  assert.equal(match.board.edges[1],2);
});

test('commands reject malformed revisions and IDs without changing a saved board',async t=>{
  const f=fixture(t),match=(await f.call(0,{command:'create',mode:'computer',size:3,difficulty:'easy'})).match!;
  for(const revision of [undefined,-1,0.5,'0'])await assert.rejects(f.call(0,{command:'move',matchId:match.id,revision,edge:0}),apiError(409));
  await assert.rejects(f.call(0,{command:'move',matchId:[],revision:0,edge:0}),apiError(400));
  await assert.rejects(f.call(0,change('move',match,{edge:'0'})),apiError(400));
  await assert.rejects(f.call(0,{command:'made-up'}),error=>error instanceof DotsApiError&&error.status===400);
  assert.deepEqual((await f.state(0)).match,match);
});

test('both classmates earn shared coins exactly once on a natural Dots finish',async t=>{
  const f=fixture(t),host=(await f.call(0,create)).match!;
  let match=(await f.call(1,change('join',host))).match!,previous=match;
  while(match.status==='playing'){
    previous=match;
    match=(await f.call(match.board.turn,change('move',match,{edge:match.board.edges.indexOf(0),coins:9999}))).match!;
  }
  for(const player of [0,1] as const){
    const expected=match.board.winner==='draw'?25:match.board.winner===player?35:15;
    assert.equal(match.rewards?.[player],expected);assert.equal((await f.state(player)).coins,500+expected);
  }
  const balances=[(await f.state(0)).coins,(await f.state(1)).coins];
  await assert.rejects(f.call(previous.board.turn,change('move',previous,{edge:previous.board.edges.indexOf(0)})),apiError(409));
  assert.deepEqual([(await f.state(0)).coins,(await f.state(1)).coins],balances);
  assert.equal(f.raw().prepare('SELECT COUNT(*) AS count FROM game_rewards').get()?.count,2);
});

test('a failed second Dots credit rolls back the final line and both wallets',async t=>{
  const f=fixture(t),host=(await f.call(0,create)).match!;
  let match=(await f.call(1,change('join',host))).match!;
  while(match.board.edges.filter(edge=>!edge).length>1)match=(await f.call(match.board.turn,change('move',match,{edge:match.board.edges.indexOf(0)}))).match!;
  f.raw().exec("CREATE TRIGGER fail_dots_reward BEFORE INSERT ON game_rewards WHEN NEW.student_id='student-1' BEGIN SELECT RAISE(ABORT,'temporary Dots reward failure'); END");
  const input=change('move',match,{edge:match.board.edges.indexOf(0)});
  await assert.rejects(f.call(match.board.turn,input),/temporary Dots reward failure/);
  assert.deepEqual((await f.state(0)).match,match);assert.equal((await f.state(0)).coins,500);assert.equal((await f.state(1)).coins,500);
  f.raw().exec('DROP TRIGGER fail_dots_reward');
  assert.equal((await f.call(match.board.turn,input)).match?.status,'completed');
  assert.equal(f.raw().prepare('SELECT COUNT(*) AS count FROM game_rewards').get()?.count,2);
});
