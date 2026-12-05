const byId = id => document.getElementById(id);
function element(tag, text, parent) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
function svg(tag, attributes, parent = byId('graph')) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  parent.append(el);
  return el;
}

const topicSelect = byId('topic');
const groupSelect = byId('group');
const topicsByName = new Map(meetupTopics.map(topic => [topic.name, topic]));
let currentTopic;
for (const family of new Set(meetupTopics.map(topic => topic.family))) {
  const optgroup = document.createElement('optgroup');
  optgroup.label = family;
  for (const topic of meetupTopics.filter(row => row.family === family)) {
    optgroup.append(new Option(`${topic.name} (${topic.count})`, topic.name));
  }
  topicSelect.append(optgroup);
}

function selectTopic(name, updateUrl = true) {
  currentTopic = topicsByName.get(name) || meetupTopics[0];
  topicSelect.value = currentTopic.name;
  if (updateUrl) {
    const url = new URL(location.href);
    url.searchParams.set('topic', currentTopic.name);
    history.replaceState(null, '', url);
  }
  groupSelect.replaceChildren();
  for (let start = 0; start < currentTopic.count; start += 30) {
    groupSelect.add(new Option(`Participants ${start + 1}–${Math.min(start + 30, currentTopic.count)}`, start));
  }
  groupSelect.disabled = currentTopic.count <= 30;
  byId('subject-family').textContent = currentTopic.family;
  byId('subject').textContent = currentTopic.name;
  byId('subject-summary').textContent = `${currentTopic.count} registrants reported a related interest.`;
  const overlap = byId('overlap');
  overlap.replaceChildren();
  if (!currentTopic.overlaps.length) element('p', 'No overlapping topics shown.', overlap).className = 'note';
  for (const related of currentTopic.overlaps) {
    const button = element('button', '', overlap);
    button.className = 'overlap-row';
    button.type = 'button';
    element('span', related.name, button);
    element('strong', related.count, button);
    button.onclick = () => {
      selectTopic(related.name);
      topicSelect.focus({preventScroll:true});
    };
  }
  drawNetwork();
}
function drawNetwork() {
  byId('graph').replaceChildren();
  byId('node-detail').textContent = '';
  const start = Number(groupSelect.value);
  const count = Math.min(30, currentTopic.count - start);
  const center = {x:300,y:170};
  const innerCount = count > 16 ? 10 : 0;
  const active = [];
  const coordinates = Array.from({length:count}, (_, index) => {
    const inner = index < innerCount;
    const size = inner ? innerCount : count - innerCount;
    const position = inner ? index : index - innerCount;
    const angle = position / size * Math.PI * 2 - Math.PI / 2 + (inner ? .14 : 0);
    return {
      x:center.x + Math.cos(angle)*(inner ? 122 : 240),
      y:center.y + Math.sin(angle)*(inner ? 83 : 138),
      number:start + index + 1
    };
  });
  svg('ellipse', {cx:center.x,cy:center.y,rx:240,ry:138,class:'orbit'});
  if (innerCount) svg('ellipse', {cx:center.x,cy:center.y,rx:122,ry:83,class:'orbit'});
  for (const point of coordinates) {
    svg('line', {x1:center.x,y1:center.y,x2:point.x,y2:point.y,class:'edge'});
  }
  svg('rect', {x:196,y:146,width:208,height:48,rx:12,class:'hub'});
  const hubText = svg('text',{x:center.x,y:175,'text-anchor':'middle',class:'hub-label'});
  hubText.textContent = currentTopic.name.length > 26 ? currentTopic.name.slice(0,25)+'…' : currentTopic.name;
  svg('title',{},hubText).textContent = currentTopic.name;
  for (const point of coordinates) {
    const label = `Anonymous participant ${point.number}`;
    const node = svg('g',{role:'button',tabindex:0,'aria-label':label,'aria-pressed':'false'});
    svg('circle',{cx:point.x,cy:point.y,r:13,class:'graph-person'},node);
    svg('text',{x:point.x,y:point.y+4,'text-anchor':'middle',class:'person-label'},node).textContent = point.number;
    svg('title',{},node).textContent = label;
    const select = () => {
      for (const previous of active.splice(0)) previous.setAttribute('aria-pressed','false');
      node.setAttribute('aria-pressed','true');
      active.push(node);
      byId('node-detail').textContent = `${label} · ${currentTopic.name}`;
    };
    node.onclick = select;
    node.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); }
    };
  }
}
topicSelect.onchange = () => selectTopic(topicSelect.value);
groupSelect.onchange = drawNetwork;
selectTopic(new URL(location.href).searchParams.get('topic'), false);

const repository = 'https://github.com/fintie/neurips2026';
const api = 'https://api.github.com/repos/fintie/neurips2026/issues';
const categories = {Intro:'Introductions', Research:'Research & papers', Hackathon:'Hackathon teams'};
const threadTitle = /^\[Meetup\]\s*\[(Intro|Research|Hackathon)\]\s*(.+)$/i;
const threadList = byId('threads');
const boardStatus = byId('board-status');
const filter = byId('thread-kind');
const composer = byId('composer');
let issues = [];
let loaded = false;
let request;

async function githubJson(url, signal) {
  const response = await fetch(url,{headers:{Accept:'application/vnd.github+json'},signal});
  if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
  return response.json();
}
function dateLabel(date) {
  return new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(new Date(date));
}
function addLink(text, url, parent) {
  const link = element('a',text,parent);
  link.href = url;
  return link;
}
function postKind(label) {
  return Object.keys(categories).find(key => key.toLowerCase() === label.toLowerCase());
}
function threadLink(number) { return `${repository}/issues/${number}`; }
function renderThreads() {
  threadList.replaceChildren();
  if (!loaded) return;
  const visible = issues.filter(issue => !filter.value || issue.kind === filter.value);
  boardStatus.textContent = visible.length ? `${visible.length} discussion${visible.length === 1 ? '' : 's'}` : 'No discussions in this category. Start a post to begin.';
  for (const thread of visible) {
    const entry = element('details','',threadList);
    entry.className = 'thread';
    const heading = element('summary','',entry);
    const meta = element('span',`${categories[thread.kind]} · ${thread.user.login} · ${dateLabel(thread.created_at)}`,heading);
    meta.className = 'thread-meta';
    element('strong', thread.displayTitle, heading).className = 'thread-title';
    element('span', `${thread.comments} comment${thread.comments === 1 ? '' : 's'}`, heading).className = 'thread-count';
    const body = element('div','',entry);
    body.className = 'thread-body';
    element('p',thread.body || '',body).className = 'post-text';
    const commentList = element('div','',body);
    let fetched = false;
    entry.addEventListener('toggle', async () => {
      if (!entry.open || fetched || !thread.comments) return;
      fetched = true;
      commentList.textContent = 'Loading replies…';
      try {
        const comments = await githubJson(`${api}/${thread.number}/comments?per_page=30`);
        commentList.replaceChildren();
        for (const comment of comments) {
          const row = element('article','',commentList);
          row.className = 'reply';
          element('strong',`${comment.user?.login || 'GitHub user'} · ${dateLabel(comment.created_at)}`,row);
          element('p',comment.body || '',row).className = 'post-text';
        }
        if (thread.comments > comments.length) addLink('Read more replies on GitHub',threadLink(thread.number),commentList);
      } catch {
        fetched = false;
        commentList.textContent = 'Replies are available in the GitHub discussion.';
      }
    });
    addLink(thread.locked ? 'Open on GitHub' : 'Comment on GitHub', threadLink(thread.number), body).className = 'outline';
  }
}
async function loadThreads() {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  boardStatus.textContent = 'Loading discussions…';
  try {
    const response = await githubJson(`${api}?state=open&sort=updated&direction=desc&per_page=50`, controller.signal);
    issues = response.flatMap(issue => {
      const match = issue.title.match(threadTitle);
      return match && !issue.pull_request && issue.user
        ? [{...issue,kind:postKind(match[1]),displayTitle:match[2]}]
        : [];
    });
    loaded = true;
    renderThreads();
  } catch (error) {
    if (error.name === 'AbortError') return;
    boardStatus.textContent = 'Couldn’t load discussions. Try Refresh or use the GitHub link below.';
  }
}
byId('refresh').onclick = loadThreads;
filter.onchange = renderThreads;
byId('start-post').onclick = () => {
  composer.hidden = false;
  byId('post-title').focus();
};
byId('cancel-post').onclick = () => {
  composer.hidden = true;
  byId('start-post').focus();
};
composer.onsubmit = event => {
  event.preventDefault();
  const title = byId('post-title').value.trim();
  const body = byId('post-text').value.trim();
  if (!title || !body) {
    byId(title ? 'post-text' : 'post-title').focus();
    return;
  }
  const kind = byId('post-kind').value;
  const draft = new URL(`${repository}/issues/new`);
  draft.searchParams.set('title', `[Meetup] [${kind}] ${title}`);
  draft.searchParams.set('body', body);
  location.assign(draft.href);
};
loadThreads();
