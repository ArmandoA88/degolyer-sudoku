/** Connect Four rules. Cells are row-major, with the top row first. */
export const CONNECT_FOUR_ROWS = 6;
export const CONNECT_FOUR_COLUMNS = 7;
export type ConnectFourDifficulty = 'easy' | 'medium' | 'hard';
export type ConnectFourBoard = {
  cells:number[];
  turn:0|1;
  status:'playing'|'completed';
  winner:0|1|'draw'|null;
  winningCells:number[];
  lastMove:number|null;
};
export function newConnectFourBoard():ConnectFourBoard {
  return {cells:Array(42).fill(0),turn:0,status:'playing',winner:null,winningCells:[],lastMove:null};
}
export function connectFourMove(board:ConnectFourBoard,column:number,player:0|1):ConnectFourBoard {
  if(board.status!=='playing')throw new Error('This Connect Four match is finished.');
  if((player!==0&&player!==1)||board.turn!==player)throw new Error('Wait for your turn.');
  if(!Number.isInteger(column)||column<0||column>=CONNECT_FOUR_COLUMNS)throw new Error('Choose a column on the board.');
  let row=CONNECT_FOUR_ROWS-1;
  while(row>=0&&board.cells[row*CONNECT_FOUR_COLUMNS+column])row--;
  if(row<0)throw new Error('That column is full. Choose another column.');
  const index=row*CONNECT_FOUR_COLUMNS+column,owner=player+1;
  const result:ConnectFourBoard={...board,cells:[...board.cells],winningCells:[],lastMove:index,turn:player===0?1:0};
  result.cells[index]=owner;
  for(const [dr,dc] of [[0,1],[1,0],[1,1],[1,-1]]){
    const line=[index];
    for(const sign of [-1,1])for(let step=1;step<CONNECT_FOUR_COLUMNS;step++){
      const r=row+dr*step*sign,c=column+dc*step*sign;
      if(r<0||r>=CONNECT_FOUR_ROWS||c<0||c>=CONNECT_FOUR_COLUMNS||result.cells[r*CONNECT_FOUR_COLUMNS+c]!==owner)break;
      line.push(r*CONNECT_FOUR_COLUMNS+c);
    }
    if(line.length>=4){result.status='completed';result.winner=player;result.winningCells=line.sort((a,b)=>a-b);return result;}
  }
  if(result.cells.every(Boolean)){result.status='completed';result.winner='draw';}
  return result;
}
const orderedColumns=[3,2,4,1,5,0,6];
const available=(board:ConnectFourBoard)=>orderedColumns.filter(column=>!board.cells[column]);
const winningLines:number[][]=[];
for(let row=0;row<CONNECT_FOUR_ROWS;row++)for(let column=0;column<CONNECT_FOUR_COLUMNS;column++)for(const [dr,dc] of [[0,1],[1,0],[1,1],[1,-1]]){
  const endRow=row+dr*3,endColumn=column+dc*3;
  if(endRow>=0&&endRow<6&&endColumn>=0&&endColumn<7)winningLines.push(Array.from({length:4},(_,i)=>(row+dr*i)*7+column+dc*i));
}
function evaluate(board:ConnectFourBoard,player:0|1){
  const owner=player+1,opponent=player===0?2:1,ownValues=[0,1,8,60,100000],otherValues=[0,1,10,75,100000];
  let value=0;
  for(let row=0;row<CONNECT_FOUR_ROWS;row++)if(board.cells[row*7+3])value+=board.cells[row*7+3]===owner?5:-5;
  for(const line of winningLines){
    let own=0,other=0;
    for(const index of line){if(board.cells[index]===owner)own++;else if(board.cells[index]===opponent)other++;}
    if(!other)value+=ownValues[own];
    if(!own)value-=otherValues[other];
  }
  return value;
}
/** Bounded alpha-beta search keeps the server responsive with many classmates. */
export function chooseConnectFourMove(board:ConnectFourBoard,difficulty:ConnectFourDifficulty):number {
  if(!['easy','medium','hard'].includes(difficulty))throw new Error('Choose Easy, Medium, or Hard for the computer.');
  if(board.status!=='playing')throw new Error('This Connect Four match is finished.');
  const choices=available(board);
  if(!choices.length)throw new Error('There are no columns left on this board.');
  if(difficulty==='easy')return choices[Math.floor(Math.random()*choices.length)];
  const root=board.turn,opponent=root===0?1:0;
  for(const column of choices)if(connectFourMove(board,column,root).winner===root)return column;
  // Defend a forced loss before considering positional play.
  for(const column of choices)if(connectFourMove({...board,turn:opponent},column,opponent).winner===opponent)return column;
  let nodes=0;
  function visit(position:ConnectFourBoard,depth:number,alpha:number,beta:number):number {
    nodes++;
    if(position.status==='completed')return position.winner==='draw'?0:position.winner===root?100000+depth:-100000-depth;
    if(depth===0||nodes>6000)return evaluate(position,root);
    const maximize=position.turn===root;
    let best=maximize?-Infinity:Infinity;
    for(const column of available(position)){
      const value=visit(connectFourMove(position,column,position.turn),depth-1,alpha,beta);
      best=maximize?Math.max(best,value):Math.min(best,value);
      if(maximize)alpha=Math.max(alpha,best);else beta=Math.min(beta,best);
      if(alpha>=beta)break;
    }
    return best;
  }
  let best=-Infinity,selected=choices[0];
  for(const column of choices){
    const score=visit(connectFourMove(board,column,root),difficulty==='hard'?5:2,best,Infinity);
    if(score>best){best=score;selected=column;}
  }
  return selected;
}
