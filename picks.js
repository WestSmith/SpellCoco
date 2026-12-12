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

    function readTurn(g, t, bonus, complete=false) {
        if (!seat(t?.by) || !cleanBoardCode(t.start) || !cleanBoardCode(t.end)
            || !Array.isArray(t.steps) || t.steps.length>REPLAY_MAX_STEPS) return null;
        const word=t.steps.at(-1);
        const skipped=complete && (word?.k==='pass' || word?.k==='timeout');
        if (!skipped && (word?.k!=='word' || !cleanBoardCode(word.b))) return null;
        let board=t.start, changed=false, swap=null;
        for (const s of t.steps.slice(0,-1)) {
            if (s?.k==='hint' || s?.k==='time') {
                if (complete && s.b!=null) return null;
                continue;
            }
            if (!cleanBoardCode(s?.b)) return null;
            if (s.k==='swap' || s.k==='undo') {
                if (cleanTileId(s.id)==null || typeof s.to!=='string') return null;
                const i=3*s.id;
                if (board[i]!==s.from || board.slice(0,i)+s.to+board.slice(i+1)!==s.b) return null;
                if (complete && s.k==='undo' && (swap?.id!==s.id || swap.from!==s.to)) return null;
            } else if (s.k!=='shuffle' && s.k!=='zoomies') return null;
            swap=s.k==='swap' ? s : null;
            board=s.b;
            changed=true;
        }
        if (skipped) return word.b==null && refill(board,t.end,[]) ? {value:null,changed:true,end:t.end} : null;
        const player=g.players[t.by];
        const entry=Array.isArray(player?.wordsPlayed) && player.wordsPlayed.find(w=>w?.round===t.round);
        if (entry && (entry.word!==word.word || entry.score!==word.score || entry.gemCount!==word.gems)) return null;
        const value=play({...word,board,name:player?.name,by:t.by,round:t.round,best:complete ? null : entry?.best},bonus);
        if (!value || !refill(board,word.b,value.ids) || !refill(word.b,t.end,[])) return null;
        return {value, changed, end:t.end};
    }

    const bonuses=()=>Array.from({length:26},(_,n)=>n<2 ? 0 : calcLongWordBonus(n));
    function turns(g) {
        if (g?.over!==true || !Array.isArray(g.players) || g.players.length!==2) return [];
        const logs=Array.isArray(g.turns) && g.turns.length ? g.turns.slice(-REPLAY_MAX_TURNS) : [g.lastTurn];
        const bonus=bonuses();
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

    // Check the redundant closing turn before any forgiving replay cleanup
    // can turn a duplicate path, omitted step or invalid score into a match.
    function sameEnding(a,b) {
        if (!a || !b || a.by!==b.by || a.round!==b.round || a.start!==b.start || a.end!==b.end
            || !Array.isArray(a.steps) || !Array.isArray(b.steps)
            || a.steps.length>=REPLAY_MAX_STEPS || a.steps.length!==b.steps.length) return false;
        return a.steps.every((s,i)=>{
            const t=b.steps[i];
            return s && t && ['k','id','from','to','b','word','score','gems'].every(k=>s[k]===t[k])
                && (s.k!=='word' || (Array.isArray(s.ids) && same(s.ids,t.ids)));
        });
    }

    // A discovery needs evidence from the whole game, including turns outside
    // the run. Otherwise we can't know whether either player submitted it.
    function finished(g) {
        const rounds=CONFIG.rounds, logs=g?.turns;
        if (g?.over!==true || g._dead || g._staleSave || !cleanGameId(g.id)
            || !Number.isInteger(rounds) || rounds<2 || rounds*2>REPLAY_MAX_TURNS
            || g.round!==rounds+1 || !seat(g.startIndex) || g.turnIndex!==g.startIndex
            || !Array.isArray(logs) || logs.length!==rounds*2 || !g.lastTurn
            || !Array.isArray(g.players) || g.players.length!==2
            || !Array.isArray(g.tiles) || g.tiles.length!==25) return false;
        const end=logs.at(-1)?.end;
        if (!cleanBoardCode(end) || !sameEnding(logs.at(-1),g.lastTurn)) return false;
        // The live Tile and its serialized snapshot use different field names.
        for (let i=0;i<25;i++) {
            const tile=g.tiles[i], j=i*3;
            if (!tile || tile.char!==end[j] || (tile.hasGem??tile.gem)!==(end[j+2]==='*')
                || ('multiplier' in tile ? tile.multiplier : tile.mult)!==(CODE_MULT[end[j+1]]||null)) return false;
        }
        return true;
    }

    function completeTurns(g,bonus) {
        const list=[], count=[0,0], points=[0,0], treats=[0,0];
        for (let i=0;i<g.turns.length;i++) {
            const t=g.turns[i], by=(g.startIndex+i)%2, p=g.players[by];
            if (t?.by!==by || t.round!==1+Math.floor(i/2) || (i && list[i-1].end!==t.start)
                || t.steps?.length>=REPLAY_MAX_STEPS || p?.id!==by || !Array.isArray(p.wordsPlayed)) return null;
            const turn=readTurn(g,t,bonus,true);
            if (!turn) return null;
            list.push(turn);
            const v=turn.value;
            if (!v) continue; // An explicit pass or timeout breaks a run.
            const entry=p.wordsPlayed[count[by]++];
            if (entry?.round!==v.round || entry.longBonus!==bonus[v.ids.length]
                || !Array.isArray(entry.tiles) || entry.tiles.length!==v.ids.length
                || !v.ids.every((id,n)=>{
                    const snap=entry.tiles[n], j=3*id;
                    return snap?.char===v.board[j] && snap.hasGem===(v.board[j+2]==='*')
                        && snap.multiplier===(CODE_MULT[v.board[j+1]]||null);
                })) return null;
            points[by]+=v.score;
            treats[by]+=v.gems;
        }
        return g.players.every((p,i)=>count[i]===p.wordsPlayed.length && p.totalGems===treats[i]
            && Number.isSafeInteger(p.gems) && p.gems>=0 && p.gemBonus===p.gems
            && p.score===points[i]+p.gems) ? list : null;
    }

    // Under Coco's paw. Each letter is read just before a real play. The
    // optional predicate can narrow the public dictionary, never expand it.
    function publicWord(w) {
        return isValidWord(w) && (trie.has(w,WordEngine.BASE) || (!privateExtras && customWords.includes(w)));
    }

    function discovery(g, valid=()=>true, preferred=null) {
        if (!finished(g) || !dictFileLoaded || !trieBuilt || privateBase || typeof valid!=='function') return null;
        const bonus=bonuses(), list=completeTurns(g,bonus);
        if (!list) return null;
        const played=new Set(list.map(t=>t.value?.word));
        const links=list.map((turn,i)=>{
            const first=list[i-1]?.value;
            return first && !turn.changed ? supplied(first,turn.value).sort((a,b)=>a-b) : [];
        });
        // Longest first. Within a length, a familiar word from the six
        // stories can win a tie. Otherwise use turn order, then reading order.
        for (let n=Math.min(10,list.length);n>=3;n--) {
            let first=null;
            for (let i=0;i+n<=list.length;i++) {
                const run=links.slice(i+1,i+n);
                for (const square of run[0]) {
                    if (!run.every(ids=>ids.includes(square))) continue;
                    const plays=list.slice(i,i+n).map(t=>t.value);
                    const word=plays.map(v=>v.board[3*square]).join('');
                    if (played.has(word) || !publicWord(word) || !plays.every(v=>publicWord(v.word))
                        || valid(word)!==true) continue;
                    const frames=plays.map(({by,name,round,word,score,gems,board,ids})=>
                        ({by,name,round,word,score,gems,board,ids}));
                    const hit={square,frames,bonus};
                    if(!preferred||preferred.has(word))return hit;
                    first??=hit;
                }
            }
            if(first)return first;
        }
        return null;
    }

    return {all,choose,clean,score,discovery};
})();
