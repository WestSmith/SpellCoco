// A keepsake holds just the two played paths (or one private favourite), their
// original boards and scoring rules. No solver, live game or dictionary lookup
// is needed to open it again.
const Picks = (() => {
    const same = (a,b) => Array.isArray(b) && a.length===b.length && a.every((v,i)=>v===b[i]);
    const seat = x => x===0 || x===1;
    const validBonus = b => Array.isArray(b) && b.length===26 && b[0]===0 && b[1]===0
        && [...b].every(n=>Number.isSafeInteger(n) && n>=0 && n<=50*99999);

    function score(board, ids, bonus) {
        if (!cleanBoardCode(board) || !Array.isArray(ids) || ids.length<2 || ids.length>25
            || !validBonus(bonus) || new Set(ids).size!==ids.length) return null;
        let word='', base=0, times=1, gems=0, last;
        for (const id of ids) {
            if (cleanTileId(id)==null || (last!=null && !NEIGHBORS[last].includes(id))) return null;
            const ch=board[3*id], m=board[3*id+1];
            word+=ch;
            base+=LETTERS[ch].val * (m==='l' ? 2 : m==='L' ? 3 : 1);
            times*=m==='w' ? 2 : m==='W' ? 3 : 1;
            if (board[3*id+2]==='*') gems++;
            last=id;
        }
        return {word,score:base*times+bonus[ids.length],gems};
    }

    function play(p, bonus) {
        if (!seat(p?.by) || !Number.isInteger(p.round) || p.round<1 || p.round>99
            || typeof p.name!=='string') return null;
        const result=score(p.board,p.ids,bonus);
        if (!result || p.word!==result.word || p.score!==result.score || p.gems!==result.gems) return null;
        // Legacy logs often have a best word but no path. Guessing its path
        // against today's dictionary could change both the answer and treats.
        let best=null;
        const b=p.best, other=b && score(p.board,b.ids,bonus);
        if (other && other.word===b.word && other.score===b.score && other.score>=result.score
            && (b.gems==null || b.gems===other.gems) && !same(p.ids,b.ids)) {
            best={ids:[...b.ids],...other};
        }
        return {name:cleanNameStr(p.name),by:p.by,round:p.round,board:p.board,ids:[...p.ids],...result,best};
    }

    // Rerolling bonuses or moving treats can change the other two characters
    // of every tile. Only a letter changed on a used tile proves the connection.
    function refill(before, after, ids) {
        for (let id=0; id<25; id++) if (before[3*id]!==after[3*id] && !ids.includes(id)) return false;
        return true;
    }
    function supplied(first, reply) {
        if (first.by===reply.by || (reply.round!==first.round && reply.round!==first.round+1)
            || !refill(first.board,reply.board,first.ids)) return [];
        return reply.ids.filter(id=>first.board[3*id]!==reply.board[3*id]);
    }

    function clean(data) {
        if (data?.v!==1 || !validBonus(data.bonus)) return null;
        const reply=play(data.reply,data.bonus), first=play(data.first,data.bonus);
        if (!reply || (!first && data.first!==null)) return null;
        const ids=first ? supplied(first,reply) : [];
        if ((first && !ids.length) || !same(ids,data.supplied)) return null;
        return {v:1,bonus:[...data.bonus],first,reply,supplied:ids};
    }

    function readTurn(g, t, bonus) {
        if (!seat(t?.by) || !cleanBoardCode(t.start) || !cleanBoardCode(t.end)
            || !Array.isArray(t.steps) || t.steps.length>REPLAY_MAX_STEPS) return null;
        const word=t.steps.at(-1);
        if (word?.k!=='word' || !cleanBoardCode(word.b)) return null;
        let board=t.start, changed=false;
        for (const s of t.steps.slice(0,-1)) {
            if (s?.k==='hint' || s?.k==='time') continue;
            if (!cleanBoardCode(s?.b)) return null;
            if (s.k==='swap' || s.k==='undo') {
                if (cleanTileId(s.id)==null || typeof s.to!=='string') return null;
                const i=3*s.id;
                if (board[i]!==s.from || board.slice(0,i)+s.to+board.slice(i+1)!==s.b) return null;
            } else if (s.k!=='shuffle' && s.k!=='zoomies') return null;
            board=s.b;
            changed=true;
        }
        const player=g.players[t.by];
        const entry=Array.isArray(player?.wordsPlayed) && player.wordsPlayed.find(w=>w?.round===t.round);
        if (entry && (entry.word!==word.word || entry.score!==word.score || entry.gemCount!==word.gems)) return null;
        const value=play({...word,board,name:player?.name,by:t.by,round:t.round,best:entry?.best},bonus);
        if (!value || !refill(board,word.b,value.ids) || !refill(word.b,t.end,[])) return null;
        return {value, changed, end:t.end};
    }

    function turns(g) {
        if (g?.over!==true || !Array.isArray(g.players) || g.players.length!==2) return [];
        const logs=Array.isArray(g.turns) && g.turns.length ? g.turns.slice(-REPLAY_MAX_TURNS) : [g.lastTurn];
        const bonus=Array.from({length:26},(_,n)=>n<2 ? 0 : calcLongWordBonus(n));
        // Preserve gaps. Filtering invalid or missed turns here would make
        // two unrelated plays look like they happened back to back.
        return logs.map((t,index)=>{
            if (logs.some((u,i)=>i!==index && u?.round===t?.round && u?.by===t?.by)) return null;
            const result=readTurn(g,t,bonus);
            return result && {...result,bonus};
        });
    }

    function all(g) {
        return turns(g).filter(Boolean).map(t=>({v:1,bonus:[...t.bonus],first:null,reply:t.value,supplied:[]}));
    }

    function choose(g) {
        const list=turns(g);
        let pick=null;
        for (let i=1; i<list.length; i++) {
            const prev=list[i-1], next=list[i];
            if (!prev || !next || next.changed || prev.end!==next.value.board) continue;
            const first=prev.value, reply=next.value;
            if (seat(g.startIndex) && reply.round!==first.round+Number(first.by!==g.startIndex)) continue;
            const ids=supplied(first,reply);
            if (!ids.length) continue;
            // Prefer the biggest reply, then the most supplied letters. Keep
            // the earliest meeting of those criteria so both seats agree.
            if (!pick || reply.score>pick.reply.score || (reply.score===pick.reply.score && ids.length>pick.supplied.length))
                pick={v:1,bonus:next.bonus,first,reply,supplied:ids};
        }
        return pick;
    }

    return {all,choose,clean,score};
})();
