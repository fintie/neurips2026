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
const composer = byId('composer');
const editor = byId('post-editor');
let request;

async function githubJson(url, signal) {
  const response = await fetch(url,{headers:{Accept:'application/vnd.github+json'},cache:'no-store',signal});
  if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
  return response.json();
}
async function loadTeamBoard() {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  byId('workflow-status').textContent = 'Loading the team board…';
  try {
    const response = [];
    for (let page = 1; ; page++) {
      const batch = await githubJson(`${api}?state=all&sort=created&direction=asc&per_page=100&page=${page}`, controller.signal);
      response.push(...batch);
      if (batch.length < 100) break;
    }
    if (controller.signal.aborted) return;
    renderWorkflow(response);
  } catch (error) {
    if (error.name === 'AbortError') return;
    byId('workflow-status').textContent = 'Couldn’t refresh team records. Try Refresh teams.';
  }
}
byId('refresh-workflow').onclick = loadTeamBoard;
function openComposer(kind) {
  byId('post-kind').value = kind;
  editor.showModal();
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
byId('cancel-post').onclick = () => editor.close();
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
  if (event.persisted) loadTeamBoard();
});
loadTeamBoard();
