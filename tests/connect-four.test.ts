import assert from 'node:assert/strict';
import test from 'node:test';
import {chooseConnectFourMove,connectFourMove,newConnectFourBoard,type ConnectFourBoard} from '../lib/connect-four';

function play(columns:number[]){let board=newConnectFourBoard();for(const column of columns)board=connectFourMove(board,column,board.turn);return board;}
test('discs fall to the lowest empty cell and turns alternate without mutating saved input',()=>{
  const original=newConnectFourBoard(),next=connectFourMove(original,3,0),third=connectFourMove(next,3,1);
  assert.equal(original.cells.every(cell=>cell===0),true);assert.equal(next.cells[38],1);assert.equal(third.cells[31],2);assert.equal(next.turn,1);assert.equal(third.turn,0);
  assert.equal(third.lastMove,31);assert.deepEqual(third.winningCells,[]);
});
test('horizontal, vertical, and both diagonal fours finish with the winning cells',()=>{
  const diagonal=[0,1,1,2,4,2,2,3,4,3,5,3,3];
  for(const columns of [[0,0,1,1,2,2,3],[0,1,0,1,0,1,0],diagonal,diagonal.map(column=>6-column)]){
    const board=play(columns);assert.equal(board.status,'completed');assert.equal(board.winner,0);assert.ok(board.winningCells.length>=4);
    assert.ok(board.winningCells.every(index=>board.cells[index]===1));
    assert.throws(()=>connectFourMove(board,6,board.turn),/finished/);
  }
});
test('a full board with no four in a row is a draw',()=>{
  const cells=Array.from({length:6},(_,row)=>Array.from({length:7},(_,column)=>((Math.floor(column/2)+row)%2)+1)).flat();
  const owner=cells[0];cells[0]=0;
  const board:ConnectFourBoard={...newConnectFourBoard(),cells,turn:owner===1?0:1};
  const result=connectFourMove(board,0,board.turn);
  assert.equal(result.winner,'draw');assert.equal(result.status,'completed');assert.equal(result.cells.every(Boolean),true);
});
test('moves reject wrong turns, full columns, and malformed columns',()=>{
  const empty=newConnectFourBoard();assert.throws(()=>connectFourMove(empty,0,1),/turn/);
  for(const column of [-1,7,0.5,NaN,Infinity])assert.throws(()=>connectFourMove(empty,column,0),/column/);
  const full=play([0,0,0,0,0,0]);assert.throws(()=>connectFourMove(full,0,full.turn),/full/);
});
test('medium and hard computers take immediate wins and block an opposing four',()=>{
  for(const difficulty of ['medium','hard'] as const){
    const winning=play([0,1,0,1,0,2]);assert.equal(chooseConnectFourMove(winning,difficulty),0);
    const threatened=play([0,1,0,1,0]);assert.equal(chooseConnectFourMove(threatened,difficulty),0);
  }
});
test('every computer difficulty chooses legal columns through a complete round',()=>{
  for(const difficulty of ['easy','medium','hard'] as const){
    let board=newConnectFourBoard(),turns=0;
    while(board.status==='playing'){
      const saved=structuredClone(board),column=chooseConnectFourMove(board,difficulty);
      assert.deepEqual(board,saved);assert.equal(board.cells[column],0);board=connectFourMove(board,column,board.turn);turns++;
    }
    assert.ok(turns>=7&&turns<=42);
  }
});
