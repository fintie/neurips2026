const byId = id => document.getElementById(id);
function element(tag, text, parent) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
const topicSelect = byId('topic');
const groupSelect = byId('group');
const topicsByName = new Map(meetupTopics.map(topic => [topic.name,{...topic,groups:[]}]));
for (const group of meetupGroups) {
  if (!topicsByName.has(group.topic)) {
    topicsByName.set(group.topic,{name:group.topic,family:group.family,overlaps:[],groups:[]});
  }
  topicsByName.get(group.topic).groups.push(group);
}
const availableTopics = [...topicsByName.values()].filter(topic => topic.groups.length);
let currentTopic;
topicSelect.replaceChildren();
for (const family of new Set(availableTopics.map(topic => topic.family))) {
  const optgroup = document.createElement('optgroup');
  optgroup.label = family;
  for (const topic of availableTopics.filter(row => row.family === family)) {
    optgroup.append(new Option(topic.name, topic.name));
  }
  topicSelect.append(optgroup);
}

function selectTopic(name, groupId) {
  const next = topicsByName.get(name);
  currentTopic = next?.groups.length ? next : availableTopics[0];
  topicSelect.value = currentTopic.name;
  groupSelect.replaceChildren();
  for (const group of currentTopic.groups) {
    groupSelect.add(new Option(`${group.label} (${group.members.length})`, group.id));
  }
  groupSelect.value = currentTopic.groups.some(group => group.id === groupId) ? groupId : currentTopic.groups[0].id;
  groupSelect.disabled = currentTopic.groups.length === 1;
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
  const group = currentTopic.groups.find(item => item.id === groupSelect.value);
  const graph = byId('graph');
  graph.replaceChildren();
  byId('subject-family').textContent = currentTopic.name;
  byId('subject').textContent = group.label;
  byId('focus-note').hidden = !group.suggestedFocus;
  byId('subject-summary').textContent = `${group.members.length} in this group · ${currentTopic.groups.length} ${currentTopic.groups.length===1?'group':'groups'} in this topic`;
  const url = new URL(location.href);
  url.searchParams.set('topic', currentTopic.name);
  url.searchParams.set('group', group.id);
  history.replaceState(null, '', url);
  element('h3',group.label,graph).className = 'graph-hub';
  const list = element('ul','',graph);
  list.className = 'graph-people';
  for (const member of group.members) {
    const row = element('li','',list);
    const person = element('button', member.name, row);
    person.className = 'graph-name';
    person.type = 'button';
    person.setAttribute('aria-haspopup','dialog');
    person.onclick = () => openProfile(member, group);
  }
}
function openProfile(member, group) {
  byId('profile-name').textContent = member.name;
  byId('profile-group').textContent = group.label;
  const links = byId('profile-links');
  links.replaceChildren();
  const contacts = [
    {label:'Email',text:member.email,href:member.email ? `mailto:${encodeURIComponent(member.email).replace('%40','@')}` : ''},
    {label:'LinkedIn',text:'Open LinkedIn',href:member.linkedin},
    {label:'X / Twitter',text:'Open X / Twitter',href:member.twitter}
  ].filter(contact => contact.href);
  for (const {label,text,href} of contacts) {
    const row = element('div','',links);
    element('dt',label,row);
    const value = element('dd','',row);
    const link = element('a',text,value);
    link.href = href;
    if (!href.startsWith('mailto:')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  }
  links.hidden = contacts.length === 0;
  byId('profile-empty').hidden = contacts.length > 0;
  byId('profile').showModal();
}
topicSelect.onchange = () => selectTopic(topicSelect.value);
groupSelect.onchange = () => drawNetwork();
const selection = new URL(location.href).searchParams;
selectTopic(selection.get('topic'), selection.get('group'));

const repository = 'https://github.com/fintie/neurips2026';
const api = 'https://api.github.com/repos/fintie/neurips2026/issues';
const categories = {Intro:'Introductions', Research:'Research & papers', Hackathon:'Hackathon teams', Project:'Hackathon projects', Help:'Hackathon Q&A', Signup:'Hackathon signups'};
const threadTitle = /^\[Meetup\]\s*\[(Intro|Research|Hackathon|Project|Help|Signup)\]\s*(.+)$/i;
const threadList = byId('threads');
const boardStatus = byId('board-status');
const filter = byId('thread-kind');
const composer = byId('composer');
let issues = [];
let currentTeamStatuses = new Map();
let loaded = false;
let request;

async function githubJson(url, signal) {
  const response = await fetch(url,{headers:{Accept:'application/vnd.github+json'},cache:'no-store',signal});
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
    if (thread.kind === 'Signup') {
      const statuses = currentTeamStatuses.get(thread.user.id) || [];
      element('span',statuses.length ? statuses.join(' · ') : 'No team application on file',heading).className = 'thread-title';
    }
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
  byId('workflow-status').textContent = 'Loading the team board…';
  try {
    const response = [];
    for (let page = 1; ; page++) {
      const batch = await githubJson(`${api}?state=all&sort=created&direction=asc&per_page=100&page=${page}`, controller.signal);
      response.push(...batch);
      if (batch.length < 100) break;
    }
    if (controller.signal.aborted) return;
    currentTeamStatuses = renderWorkflow(response);
    issues = response.filter(issue=>issue.state==='open').sort((a,b)=>b.updated_at.localeCompare(a.updated_at)).flatMap(issue => {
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
    byId('workflow-status').textContent = 'Couldn’t refresh team records. Try Refresh teams.';
  }
}
byId('refresh').onclick = loadThreads;
byId('refresh-workflow').onclick = loadThreads;
filter.onchange = renderThreads;
function openComposer(kind) {
  composer.hidden = false;
  byId('post-kind').value = kind;
  location.hash = 'discussions';
  byId('post-title').focus();
}
function publishDraft(kind, title, body) {
  const draft = new URL(`${repository}/issues/new`);
  draft.searchParams.set('title', `[Meetup] [${kind}] ${title}`);
  draft.searchParams.set('body', body);
  location.assign(draft.href);
}
const signup = byId('hackathon-signup');
for (const button of document.querySelectorAll('[data-compose]')) {
  button.onclick = () => openComposer(button.dataset.compose);
}
for (const button of document.querySelectorAll('[data-browse]')) {
  button.onclick = () => {
    filter.value = button.dataset.browse;
    renderThreads();
    location.hash = 'discussions';
    filter.focus();
  };
}
byId('register-now').onclick = () => {
  byId('signup-later').open = true;
  byId('signup-name').focus();
};
byId('cancel-signup').onclick = () => {
  const section = byId('signup-later');
  section.open = false;
  section.querySelector('summary').focus();
};
signup.onsubmit = event => {
  event.preventDefault();
  const fields = ['signup-name','signup-skills','signup-availability'];
  const blank = fields.find(id => !byId(id).value.trim());
  if (blank) { byId(blank).focus(); return; }
  const name = byId('signup-name').value.trim();
  const status = byId('signup-status').value;
  const skills = byId('signup-skills').value.trim();
  const availability = byId('signup-availability').value.trim();
  const goal = byId('signup-goal').value.trim();
  const body = [`Team status: ${status}`, `Skills or interests: ${skills}`, `Availability: ${availability}`];
  if (goal) body.push(`Project interests: ${goal}`);
  publishDraft('Signup',`Hackathon registration for ${name}`,body.join('\n\n'));
};
byId('start-post').onclick = () => openComposer('Intro');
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
  publishDraft(byId('post-kind').value,title,body);
};
window.addEventListener('pageshow', event => {
  if (event.persisted) loadThreads();
});
loadThreads();
