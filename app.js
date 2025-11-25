/* 시그널 프로토타입 - 순수 JS 로컬스토리지 버전
   카테고리: GENERAL, SCHOOL_PROJECT, CONCERN, FRONTEND, BACKEND, SECURITY, MODELING
   기능: 질문/답변, 익명, 비속어 필터, 카테고리, 즐겨찾기, 좋아요, 채택, 유사 추천(GENERAL), 질문 삭제
   추가: 오늘 많이 올라온 질문(오늘 작성 + (답변수+좋아요수) 상위 노출)
*/

const LS_KEY = 'signal_proto_data_v2';
const profanityList = ['씨발','병신','미친','새끼','좆','개새끼','fuck','shit','bitch','느금마','애미','개새끼','좆까','ㅅㅂ','시발','ㅅ ㅂ','시@발','시 발','ㅅㅣㅂㅏㄹ','시!발','쓰발','슈발'];
const CATEGORY_LABEL = {
  GENERAL: '일반',
  SCHOOL_PROJECT: '학교 프로젝트',
  CONCERN: '고민',
  FRONTEND: '프론트엔드',
  BACKEND: '백엔드',
  SECURITY: '보안',
  MODELING: '모델링'
};

let state = loadState();
let ui = { currentCategory:'', showFavoritesOnly:false, searchKeyword:'', selectedQuestionId:null };

function defaultState() {
  return {
    users:[{id:1,nickname:'학생A'},{id:2,nickname:'학생B'},{id:3,nickname:'학생C'}],
    currentUserId:1,
    questions:[],
    answers:[],
    likes:[],
    favorites:[],
    seq:1
  };
}
function loadState(){ try{const r=localStorage.getItem(LS_KEY); return r?JSON.parse(r):defaultState();}catch(e){return defaultState();}}
function saveState(){ localStorage.setItem(LS_KEY, JSON.stringify(state)); }
function nextId(){ return state.seq++; }
function formatTime(ts){ return new Date(ts).toLocaleString('ko-KR',{hour12:false}); }
function escapeHtml(str=''){ return str.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function getUserNickname(uid, anon){ if(anon) return '익명'; const u=state.users.find(u=>u.id===uid); return u?u.nickname:'사용자'; }
function isProfane(t){ if(!t) return []; const l=t.toLowerCase(); return profanityList.filter(w=>l.includes(w)); }
function tokenize(t){ return t.toLowerCase().replace(/[^a-z0-9가-힣 ]/g,' ').split(/\s+/).filter(x=>x.length>1); }
function isToday(ts){
  const d=new Date(ts), now=new Date();
  return d.getFullYear()===now.getFullYear() && d.getMonth()===now.getMonth() && d.getDate()===now.getDate();
}

// 데이터 조작
function createQuestion({title, body, category, anonymous}) {
  const id=nextId();
  state.questions.push({id,title,body,category,anonymous,status:'OPEN',userId:state.currentUserId,createdAt:Date.now()});
  saveState(); return id;
}
function createAnswer({questionId, body, anonymous}) {
  const id=nextId();
  state.answers.push({id,questionId,body,anonymous,accepted:false,userId:state.currentUserId,createdAt:Date.now()});
  saveState(); return id;
}
function toggleLike(type, tid){
  const ex=state.likes.find(l=>l.userId===state.currentUserId&&l.targetType===type&&l.targetId===tid);
  if(ex) state.likes=state.likes.filter(l=>l!==ex); else state.likes.push({id:nextId(),userId:state.currentUserId,targetType:type,targetId:tid});
  saveState();
}
function toggleFavorite(qid){
  const ex=state.favorites.find(f=>f.userId===state.currentUserId&&f.questionId===qid);
  if(ex) state.favorites=state.favorites.filter(f=>f!==ex); else state.favorites.push({id:nextId(),userId:state.currentUserId,questionId:qid});
  saveState();
}
function acceptAnswer(aid){
  const ans=state.answers.find(a=>a.id===aid); if(!ans) return;
  const q=state.questions.find(q=>q.id===ans.questionId); if(!q||q.userId!==state.currentUserId){ alert('질문자만 채택 가능'); return; }
  state.answers.filter(a=>a.questionId===q.id).forEach(a=>a.accepted=false);
  ans.accepted=true; q.status='RESOLVED'; saveState();
}
function getQuestionAnswers(qid){ return state.answers.filter(a=>a.questionId===qid).sort((a,b)=>a.createdAt-b.createdAt); }
function countLikes(type, tid){ return state.likes.filter(l=>l.targetType===type&&l.targetId===tid).length; }
function hasLiked(type, tid){ return !!state.likes.find(l=>l.userId===state.currentUserId&&l.targetType===type&&l.targetId===tid); }
function isFavorited(qid){ return !!state.favorites.find(f=>f.userId===state.currentUserId&&f.questionId===qid); }

function deleteQuestion(qid){
  const q=state.questions.find(q=>q.id===qid);
  if(!q) return;
  if(q.userId!==state.currentUserId){ alert('본인 질문만 삭제 가능'); return; }
  if(!confirm('질문을 삭제하시겠습니까? (답변/관련 데이터 모두 제거)')) return;
  const answerIds = state.answers.filter(a=>a.questionId===qid).map(a=>a.id);
  state.answers = state.answers.filter(a=>a.questionId!==qid);
  state.likes = state.likes.filter(l => !( (l.targetType==='Q'&&l.targetId===qid) || (l.targetType==='A'&&answerIds.includes(l.targetId)) ));
  state.favorites = state.favorites.filter(f=>f.questionId!==qid);
  state.questions = state.questions.filter(q=>q.id!==qid);
  saveState();
  if(ui.selectedQuestionId===qid) ui.selectedQuestionId=null;
  renderQuestionList();
  renderQuestionDetail(ui.selectedQuestionId);
  renderTodayHot();
}

/* 유사 질문 (GENERAL만) */
let similarDebounceTimer=null;
function updateSimilarBox(){
  clearTimeout(similarDebounceTimer);
  similarDebounceTimer=setTimeout(()=>{
    const title=document.getElementById('qTitle').value;
    const body=document.getElementById('qBody').value;
    const category=document.getElementById('qCategory').value;
    if(category!=='GENERAL'){ document.getElementById('similarBox').innerHTML=''; return; }
    if(title.length<2&&body.length<4){ document.getElementById('similarBox').innerHTML=''; return; }
    const inputTokens=new Set(tokenize(title+' '+body));
    const scores=state.questions.filter(q=>q.category==='GENERAL').map(q=>{
      const tokens=new Set(tokenize(q.title+' '+q.body));
      let score=0; inputTokens.forEach(t=>{ if(tokens.has(t)) score++; });
      return {id:q.id,title:q.title,score};
    }).filter(s=>s.score>0).sort((a,b)=>b.score-a.score).slice(0,5);
    document.getElementById('similarBox').innerHTML = scores.length
      ? '<b>유사 질문(일반):</b> '+scores.map(s=>`[${s.score}] ${escapeHtml(s.title)}`).join(' | ')
      : '<span class="muted">유사 질문 없음</span>';
  },250);
}

// 오늘 많이 올라온 질문 렌더
function renderTodayHot(){
  const el = document.getElementById('todayHotList');
  if (!el) return;
  let qs = state.questions.filter(q=>isToday(q.createdAt));
  if (!qs.length){
    el.innerHTML = '<div class="hot-card">오늘 등록된 질문이 아직 없습니다.</div>';
    return;
  }
  const scored = qs.map(q=>{
    const answers = getQuestionAnswers(q.id).length;
    const likes = countLikes('Q', q.id);
    return {q, score: answers + likes, answers, likes};
  }).sort((a,b)=> b.score - a.score || b.q.createdAt - a.q.createdAt).slice(0,8);

  el.innerHTML = scored.map(({q,score,answers,likes}) => `
    <div class="hot-card">
      <div class="hot-title">${escapeHtml(q.title)}</div>
      <div class="hot-meta">
        <span class="badge category">${CATEGORY_LABEL[q.category]}</span>
        ${q.anonymous ? '<span class="badge anonymous">익명</span>' : ''}
        ${q.status==='RESOLVED' ? '<span class="badge resolved">해결</span>' : ''}
        <span>${formatTime(q.createdAt)}</span>
      </div>
      <div class="hot-score">점수: ${score} (답변 ${answers} · 좋아요 ${likes})</div>
      <div class="hot-actions">
        <button data-id="${q.id}" class="open-hot">열기</button>
        <button data-id="${q.id}" class="like-hot ${hasLiked('Q', q.id)?'active like-btn':''}">좋아요</button>
        <button data-id="${q.id}" class="fav-hot ${isFavorited(q.id)?'active fav-btn':''}">즐겨찾기</button>
      </div>
    </div>
  `).join('');

  el.querySelectorAll('.open-hot').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      ui.selectedQuestionId = Number(btn.dataset.id);
      renderQuestionDetail(ui.selectedQuestionId);
      // 스크롤 이동
      document.getElementById('questionDetail').scrollIntoView({behavior:'smooth'});
    });
  });
  el.querySelectorAll('.like-hot').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      toggleLike('Q', Number(btn.dataset.id));
      renderTodayHot();
      renderQuestionList();
      if (ui.selectedQuestionId === Number(btn.dataset.id)) renderQuestionDetail(ui.selectedQuestionId);
    });
  });
  el.querySelectorAll('.fav-hot').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      toggleFavorite(Number(btn.dataset.id));
      renderTodayHot();
      renderQuestionList();
      if (ui.selectedQuestionId === Number(btn.dataset.id)) renderQuestionDetail(ui.selectedQuestionId);
    });
  });
}

// 렌더 목록
function renderQuestionList(){
  const listEl=document.getElementById('questionList'); listEl.innerHTML='';
  let qs=[...state.questions].sort((a,b)=>b.createdAt-a.createdAt);
  if(ui.currentCategory) qs=qs.filter(q=>q.category===ui.currentCategory);
  if(ui.showFavoritesOnly){
    const favIds=state.favorites.filter(f=>f.userId===state.currentUserId).map(f=>f.questionId);
    qs=qs.filter(q=>favIds.includes(q.id));
  }
  if(ui.searchKeyword.trim()){
    const kw=ui.searchKeyword.toLowerCase();
    qs=qs.filter(q=>q.title.toLowerCase().includes(kw)||q.body.toLowerCase().includes(kw));
  }
  if(!qs.length){ listEl.innerHTML='<div class="empty-msg">질문이 없습니다.</div>'; return; }

  qs.forEach(q=>{
    const card=document.createElement('div');
    card.className='question-card'+(q.status==='RESOLVED'?' resolved':'');
    const canDelete = q.userId===state.currentUserId;
    card.innerHTML=`
      <div class="question-title">${escapeHtml(q.title)}</div>
      <div class="meta">
        <span class="badge category">${CATEGORY_LABEL[q.category]}</span>
        ${q.anonymous?'<span class="badge anonymous">익명</span>':''}
        ${q.status==='RESOLVED'?'<span class="badge resolved">해결</span>':''}
        ${isFavorited(q.id)?'<span class="badge favorite">★즐겨찾기</span>':''}
        <span>${formatTime(q.createdAt)}</span>
      </div>
      <div class="snippet">${escapeHtml(q.body).slice(0,120)}${q.body.length>120?'...':''}</div>
      <div class="meta">작성자: ${escapeHtml(getUserNickname(q.userId,q.anonymous))} · 좋아요 ${countLikes('Q',q.id)}</div>
      <div class="actions">
        <button class="like-btn ${hasLiked('Q',q.id)?'active':''}" data-id="${q.id}">좋아요</button>
        <button class="fav-btn ${isFavorited(q.id)?'active':''}" data-id="${q.id}">즐겨찾기</button>
        <button class="detail-btn" data-id="${q.id}">상세</button>
        ${canDelete?`<button class="del-btn" data-id="${q.id}">삭제</button>`:''}
      </div>`;
    listEl.appendChild(card);
  });

  listEl.querySelectorAll('.like-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{ toggleLike('Q',Number(btn.dataset.id)); renderQuestionList(); if(ui.selectedQuestionId===Number(btn.dataset.id)) renderQuestionDetail(ui.selectedQuestionId); renderTodayHot(); });
  });
  listEl.querySelectorAll('.fav-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{ toggleFavorite(Number(btn.dataset.id)); renderQuestionList(); if(ui.selectedQuestionId===Number(btn.dataset.id)) renderQuestionDetail(ui.selectedQuestionId); renderTodayHot(); });
  });
  listEl.querySelectorAll('.detail-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{ ui.selectedQuestionId=Number(btn.dataset.id); renderQuestionDetail(ui.selectedQuestionId); });
  });
  listEl.querySelectorAll('.del-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{ deleteQuestion(Number(btn.dataset.id)); });
  });
}

// 렌더 상세
function renderQuestionDetail(id){
  const q=state.questions.find(q=>q.id===id);
  const detailEl=document.getElementById('questionDetail');
  if(!q){ detailEl.innerHTML='질문을 찾을 수 없습니다.'; return; }
  const answers=getQuestionAnswers(id);
  const canDelete = q.userId===state.currentUserId;
  detailEl.classList.remove('empty');
  detailEl.innerHTML=`
    <div class="detail-header">
      <div class="question-title">${escapeHtml(q.title)}</div>
      <div class="meta">
        <span class="badge category">${CATEGORY_LABEL[q.category]}</span>
        ${q.anonymous?'<span class="badge anonymous">익명</span>':''}
        ${q.status==='RESOLVED'?'<span class="badge resolved">해결</span>':''}
        ${isFavorited(q.id)?'<span class="badge favorite">★즐겨찾기</span>':''}
      </div>
      <div class="meta">작성자: ${escapeHtml(getUserNickname(q.userId,q.anonymous))} · 생성: ${formatTime(q.createdAt)}</div>
      <div class="body-full">${escapeHtml(q.body)}</div>
      <div class="inline-actions">
        <button class="like-btn ${hasLiked('Q',q.id)?'active':''}" id="detailLikeQ">질문 좋아요 (${countLikes('Q',q.id)})</button>
        <button class="fav-btn ${isFavorited(q.id)?'active':''}" id="detailFavQ">즐겨찾기</button>
        ${canDelete?`<button class="del-btn" id="detailDeleteQ">질문 삭제</button>`:''}
      </div>
    </div>
    <hr/>
    <div class="answer-section">
      <h3>답변 (${answers.length})</h3>
      <div class="answer-list">
        ${answers.map(a=>renderAnswerHTML(a,q)).join('')||'<div class="empty-msg">답변 없음</div>'}
      </div>
      <div class="answer-create">
        <textarea id="ansBody" placeholder="답변 내용을 입력하세요"></textarea>
        <label><input type="checkbox" id="ansAnon"/> 익명</label>
        <div id="ansWarn" class="warn"></div>
        <button id="createAnswerBtn" class="primary">답변 등록</button>
      </div>
    </div>`;

  document.getElementById('detailLikeQ').addEventListener('click',()=>{ toggleLike('Q',q.id); renderQuestionDetail(q.id); renderQuestionList(); renderTodayHot(); });
  document.getElementById('detailFavQ').addEventListener('click',()=>{ toggleFavorite(q.id); renderQuestionDetail(q.id); renderQuestionList(); });
  if(canDelete){
    document.getElementById('detailDeleteQ').addEventListener('click',()=>{ deleteQuestion(q.id); });
  }

  const ansBodyEl=document.getElementById('ansBody');
  ansBodyEl.addEventListener('input',()=>{
    const hits=isProfane(ansBodyEl.value);
    document.getElementById('ansWarn').textContent=hits.length?`비속어 감지: ${hits.join(',')}`:'';
  });
  document.getElementById('createAnswerBtn').addEventListener('click',()=>{
    const body=ansBodyEl.value.trim();
    const anon=document.getElementById('ansAnon').checked;
    const hits=isProfane(body);
    if(!body){ alert('본문을 입력하세요'); return; }
    if(hits.length){ alert('비속어 포함: '+hits.join(',')); return; }
    createAnswer({questionId:q.id, body, anonymous:anon});
    ansBodyEl.value=''; renderQuestionDetail(q.id); renderQuestionList(); renderTodayHot();
  });

  detailEl.querySelectorAll('.like-answer-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{
      toggleLike('A',Number(btn.dataset.aid));
      renderQuestionDetail(q.id); renderQuestionList(); renderTodayHot();
    });
  });
  detailEl.querySelectorAll('.accept-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{
      acceptAnswer(Number(btn.dataset.aid));
      renderQuestionDetail(q.id); renderQuestionList(); renderTodayHot();
    });
  });
}

function renderAnswerHTML(a,q){
  return `
    <div class="answer-card ${a.accepted?'accepted':''}">
      <div class="answer-body">${escapeHtml(a.body)}</div>
      <div class="answer-meta">
        <span>${escapeHtml(getUserNickname(a.userId,a.anonymous))}</span>
        <span>${formatTime(a.createdAt)}</span>
        ${a.accepted?'<span class="badge resolved">채택됨</span>':''}
        <span>좋아요 ${countLikes('A',a.id)}</span>
      </div>
      <div class="inline-actions">
        <button class="like-answer-btn ${hasLiked('A',a.id)?'active':''}" data-aid="${a.id}">좋아요</button>
        ${!a.accepted && q.userId===state.currentUserId ? `<button class="accept-btn" data-aid="${a.id}">채택</button>`:''}
      </div>
    </div>`;
}

// 초기 UI
function initCategoryTabs(){
  const cats=['','GENERAL','SCHOOL_PROJECT','CONCERN','FRONTEND','BACKEND','SECURITY','MODELING'];
  const tabsEl=document.getElementById('categoryTabs'); tabsEl.innerHTML='';
  cats.forEach(c=>{
    const tab=document.createElement('div');
    tab.className='tab'+(ui.currentCategory===c?' active':'');
    tab.textContent=c===''?'전체':CATEGORY_LABEL[c];
    tab.addEventListener('click',()=>{
      ui.currentCategory=c; ui.showFavoritesOnly=false;
      renderQuestionList(); initCategoryTabs();
    });
    tabsEl.appendChild(tab);
  });
}
function initUserSelect(){
  const sel=document.getElementById('userSelect'); sel.innerHTML='';
  state.users.forEach(u=>{
    const opt=document.createElement('option');
    opt.value=u.id; opt.textContent=`${u.id} - ${u.nickname}`;
    sel.appendChild(opt);
  });
  sel.value=state.currentUserId;
  sel.addEventListener('change',()=>{
    state.currentUserId=Number(sel.value); saveState();
    renderQuestionList(); if(ui.selectedQuestionId) renderQuestionDetail(ui.selectedQuestionId); renderTodayHot();
  });
  document.getElementById('addUserBtn').addEventListener('click',()=>{
    const nick=prompt('닉네임 입력'); if(!nick) return;
    const id=nextId(); state.users.push({id,nickname:nick}); saveState(); initUserSelect();
  });
}
function initCreateForm(){
  const titleEl=document.getElementById('qTitle');
  const bodyEl=document.getElementById('qBody');
  const catEl=document.getElementById('qCategory');
  const anonEl=document.getElementById('qAnon');

  titleEl.addEventListener('input',handleQuestionDraftInput);
  bodyEl.addEventListener('input',handleQuestionDraftInput);
  catEl.addEventListener('change',()=>{
    if(catEl.value==='CONCERN') anonEl.checked=true;
    handleQuestionDraftInput();
  });

  document.getElementById('createQuestionBtn').addEventListener('click',()=>{
    const title=titleEl.value.trim();
    const body=bodyEl.value.trim();
    const category=catEl.value;
    const anonymous=anonEl.checked;
    if(!title||!body){ alert('제목/본문을 입력하세요'); return; }
    const hits=isProfane(title+' '+body);
    if(hits.length){ alert('비속어 포함: '+hits.join(',')); return; }
    const id=createQuestion({title,body,category,anonymous});
    titleEl.value=''; bodyEl.value=''; document.getElementById('similarBox').innerHTML='';
    renderQuestionList(); ui.selectedQuestionId=id; renderQuestionDetail(id); renderTodayHot();
  });
}
function handleQuestionDraftInput(){
  const title=document.getElementById('qTitle').value;
  const body=document.getElementById('qBody').value;
  const category=document.getElementById('qCategory').value;
  const hits=isProfane(title+' '+body);
  document.getElementById('profanityWarn').textContent=hits.length?`비속어 감지: ${hits.join(',')}`:'';
  if(category==='GENERAL') updateSimilarBox(); else document.getElementById('similarBox').innerHTML='';
}
function initSearchControls(){
  document.getElementById('searchBtn').addEventListener('click',()=>{
    ui.searchKeyword=document.getElementById('searchInput').value.trim();
    ui.showFavoritesOnly=false; renderQuestionList();
  });
  document.getElementById('resetSearchBtn').addEventListener('click',()=>{
    ui.searchKeyword=''; document.getElementById('searchInput').value=''; renderQuestionList();
  });
  document.getElementById('showFavoritesBtn').addEventListener('click',()=>{
    ui.showFavoritesOnly=true; renderQuestionList();
  });
  document.getElementById('showAllBtn').addEventListener('click',()=>{
    ui.showFavoritesOnly=false; ui.searchKeyword=''; document.getElementById('searchInput').value=''; renderQuestionList();
  });
}

function init(){
  initCategoryTabs();
  initUserSelect();
  initCreateForm();
  initSearchControls();
  renderTodayHot();
  renderQuestionList();
}
document.addEventListener('DOMContentLoaded', init);