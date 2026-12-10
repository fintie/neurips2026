const hackathonRepo = 'https://github.com/fintie/neurips2026';
const submissionDeadline = Date.parse(document.getElementById('submission-deadline').dateTime);
const submissionsOpen = () => Date.now() < submissionDeadline;
const workflowRecord = /^\[Hackathon\] \[(Team|Join|Accept|Decline|Progress|Final)\](?: #([1-9]\d*))? (.+)$/;
const signupRecord = /^\[Meetup\]\s*\[Signup\]\s*\S/i;
const participant = issue => issue.user?.id;
const issueLink = number => `${hackathonRepo}/issues/${number}`;
const textValue = value => typeof value === 'string' ? value.trim() : '';

function httpsLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function workflowFields(body) {
  const values = new Map();
  for (const line of (body || '').split(/\r?\n/)) {
    const separator = line.indexOf(': ');
    if (separator < 0) continue;
    const label = line.slice(0, separator);
    if (!values.has(label)) values.set(label, line.slice(separator + 2).trim());
  }
  return values;
}

function teammateHandles(value, captain = '') {
  const handles = new Set([captain.toLowerCase()]);
  const teammates = [];
  for (const entry of (value || '').split(/[\s,]+/)) {
    const handle = entry.replace(/^@/, '');
    const key = handle.toLowerCase();
    if (!/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(handle) || handles.has(key)) continue;
    handles.add(key);
    teammates.push(handle);
  }
  return teammates;
}

function hackathonState(rawIssues) {
  const teams = new Map();
  const applications = new Map();
  const signups = new Map();
  const byOrder = rawIssues.filter(issue => !issue.pull_request && participant(issue))
    .sort((a,b) => a.number-b.number);
  for (const issue of byOrder) {
    if (signupRecord.test(issue.title)) { signups.set(participant(issue),issue.user.login); continue; }
    const match = issue.title.match(workflowRecord);
    if (!match) continue;
    const [,kind,reference,title] = match;
    const ref = Number(reference);
    const actor = participant(issue);
    const fields = workflowFields(issue.body);
    if (kind === 'Team') {
      if (!reference && textValue(issue.body)) {
        const type = fields.get('Team type') ?? fields.get('Join requests');
        const solo = type === 'Work solo';
        const closed = solo || type === 'Closed';
        const teammates = type === 'Closed' ? teammateHandles(fields.get('Teammates'), issue.user.login) : [];
        teams.set(issue.number,{issue,title,solo,closed,teammates,applications:new Map(),progress:[],submissions:[]});
        signups.set(actor,issue.user.login);
      }
      continue;
    }
    if (!ref) continue;
    if (kind === 'Accept' || kind === 'Decline') {
      const application = applications.get(ref);
      if (application && actor === participant(application.team.issue)) {
        application.status = kind === 'Accept' ? 'Accepted' : 'Declined';
        application.decision = issue;
      }
      continue;
    }
    const team = teams.get(ref);
    if (!team) continue;
    const captain = actor === participant(team.issue);
    if (kind === 'Join' && !team.closed && !captain && !team.applications.has(actor) && textValue(issue.body)) {
      const application = {issue,team,status:'Pending'};
      applications.set(issue.number, application);
      team.applications.set(actor, application);
      signups.set(actor,issue.user.login);
    } else if (kind === 'Progress' && (captain || team.applications.get(actor)?.status === 'Accepted') && textValue(issue.body)) {
      team.progress.push({issue,title});
    } else if (kind === 'Final') {
      const repository = httpsLink(fields.get('Repository'));
      const demo = httpsLink(fields.get('Demo'));
      const summary = fields.get('Summary');
      if (!captain) {
        team.submissionProblem = {issue,reason:`Use @${team.issue.user.login}, the account that created this team, to submit its final project.`};
      } else if (!(Date.parse(issue.created_at) < submissionDeadline)) {
        team.submissionProblem = {issue,reason:'This issue was published after the submission deadline.'};
      } else if (!summary || !(repository || demo)) {
        team.submissionProblem = {issue,reason:'Edit the issue to include a project summary and an HTTPS link to your code or demo.'};
      } else {
        team.submissions.push({issue,title,summary,repository,demo});
      }
    }
  }
  return {teams:[...teams.values()].reverse(),registrations:signups.size, participants:signups};
}

const workflowForms = {
  Team:{heading:'Create a team',instructions:'The GitHub account that creates the team is its captain. Submit the prefilled issue on GitHub to publish your team.',fields:[
    {label:'Team name',key:'title',max:90},{label:'Project idea',key:'Idea',max:380},
    {label:'How are you taking part?',key:'Team type',options:[
      {value:'Open',label:'I’m looking for teammates'},
      {value:'Closed',label:'I have my own team'},
      {value:'Work solo',label:'Work solo'},
    ]},
    {label:'Teammates’ GitHub usernames, separated by commas',key:'Teammates',max:400,optional:true},
    {label:'Roles you need',key:'Looking for',max:180,optional:true}]},
  Join:{heading:'Request to join',instructions:'Publish one GitHub issue per team using your own account. The draft tags the captain. Use the status link in your issue to check for a decision.',fields:[
    {label:'Skills and how you’d contribute',key:'Contribution',max:300}]},
  Progress:{heading:'Post a progress update',instructions:'The captain and confirmed team members can post updates.',fields:[
    {label:'Milestone',key:'title',max:90},{label:'What you completed',key:'Progress',max:420},{label:'Next steps or blockers',key:'Next steps',max:240,optional:true}]},
  Final:{heading:'Submit the final project',instructions:'Add a link to your code or demo. Choose Continue to GitHub, then select Create on GitHub to submit. Use Check my submission in the issue to return here and see your receipt.',fields:[
    {label:'Project title',key:'title',max:90},{label:'What you built',key:'Summary',max:380},
    {label:'Repository URL',key:'Repository',max:200,type:'url',optional:true},
    {label:'Demo or video URL',key:'Demo',max:200,type:'url',optional:true}]},
};

function recordDraft(kind, title, ref, body) {
  const url = new URL(hackathonRepo+'/issues/new');
  url.searchParams.set('title',`[Hackathon] [${kind}]${ref ? ` #${ref}` : ''} ${title}`);
  url.searchParams.set('body',body);
  return url.href;
}

function workflowText(tag, text, parent) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function workflowLink(text, href, parent) {
  const link = workflowText('a',text,parent);
  link.href = href;
  return link;
}

function workflowButton(text, handler, parent, className = 'outline') {
  const button = workflowText('button', text, parent);
  button.type = 'button';
  button.className = className;
  button.onclick = handler;
  return button;
}

function openWorkflowForm(kind, team) {
  const definition = workflowForms[kind];
  const dialog = document.getElementById('workflow-dialog');
  const form = document.getElementById('workflow-form');
  const fields = document.getElementById('workflow-fields');
  const feedback = document.getElementById('workflow-feedback');
  document.getElementById('workflow-heading').textContent=definition.heading;
  document.getElementById('workflow-instructions').textContent = kind === 'Final'
    ? `Only @${team.issue.user.login}, who created this team, can submit its final project. ${definition.instructions}`
    : definition.instructions;
  fields.replaceChildren();
  feedback.textContent = '';
  const inputs = new Map();
  for (const field of definition.fields) {
    const id = 'workflow-field-'+inputs.size;
    const parent = field.key === 'Teammates' ? workflowText('div','',fields) : fields;
    const label = workflowText('label',field.label+(field.optional?' (optional)':''),parent);
    label.htmlFor = id;
    const input = workflowText(field.options ? 'select' : 'input','',parent);
    input.id = id;
    input.required = !field.optional;
    if (field.options) {
      for (const option of field.options) workflowText('option',option.label,input).value = option.value;
    } else {
      input.type = field.type || 'text';
      input.maxLength = field.max;
    }
    inputs.set(field.key,input);
  }
  if (kind === 'Team') {
    const type = inputs.get('Team type');
    const teammates = inputs.get('Teammates');
    type.onchange = () => {
      teammates.disabled = type.value !== 'Closed';
      teammates.parentElement.hidden = teammates.disabled;
    };
    type.onchange();
  }
  form.onsubmit = event => {
    event.preventDefault();
    feedback.textContent = '';
    if (kind === 'Final' && !submissionsOpen()) {
      feedback.textContent = 'The final submission deadline has passed.';
      return;
    }
    const values = definition.fields.filter(field => !inputs.get(field.key).disabled)
      .map(field => [field,textValue(inputs.get(field.key).value)]);
    const missing = values.find(([field,value]) => !field.optional && !value);
    if (missing) { inputs.get(missing[0].key).focus(); return; }
    const links = values.filter(([field,value]) => field.type === 'url' && value);
    if (kind === 'Final' && (!links.length || links.some(([,value]) => !httpsLink(value)))) {
      feedback.textContent = 'Enter at least one valid HTTPS repository or demo link.';
      return;
    }
    const name = inputs.get('title')?.value.trim();
    const title = {
      Team: name,
      Join: team && `Request to join ${team.title}`,
      Progress: team && `${team.title} — Progress update: ${name}`,
      Final: team && `${team.title} — Final project: ${name}`,
    }[kind];
    let body = values.map(([field,value]) => [field,field.key === 'Teammates' ? teammateHandles(value).join(', ') : value])
      .filter(([field,value]) => field.key !== 'title' && value)
      .map(([field,value]) => `${field.key}: ${value}`).join('\n\n');
    if (kind === 'Join') {
      const receipt = crypto.randomUUID();
      try { sessionStorage.setItem('hackathon-join-receipt',receipt); } catch {}
      const back = new URL('https://neurips.nextgenius.com.au/');
      back.searchParams.set('join',receipt);
      back.hash = 'join-hackathon';
      body = `@${team.issue.user.login}, you have a new join request for team #${team.issue.number}.\n\n${body}\n\nRequest receipt: ${receipt}\n\n[Check join request status](${back.href})`;
    }
    if (kind === 'Final') {
      const back = new URL('https://neurips.nextgenius.com.au/');
      back.hash = `team-${team.issue.number}`;
      body += `\n\n[Check my submission](${back.href})`;
    }
    location.assign(recordDraft(kind,title,team?.issue.number,body));
  };
  dialog.showModal();
}

function teamStatuses(teams) {
  const statuses = new Map();
  function add(id, status) {
    if (!statuses.has(id)) statuses.set(id,[]);
    statuses.get(id).push(status);
  }
  for (const team of teams) {
    add(participant(team.issue), `${team.title} · Captain`);
    for (const application of team.applications.values()) {
      add(participant(application.issue), `${team.title} · ${application.status}`);
    }
  }
  return statuses;
}

function joinReceiptMessage(rawIssues, teams, receipt) {
  const record = rawIssues.find(issue => !issue.pull_request &&
    issue.title.match(workflowRecord)?.[1] === 'Join' && workflowFields(issue.body).get('Request receipt') === receipt);
  if (!record) return 'Join request not found yet. Submit the issue on GitHub, then select Refresh teams.';
  const teamId = Number(record.title.match(workflowRecord)[2]);
  const team = teams.find(item=>item.issue.number === teamId);
  if (!team) return `Request #${record.number} was published, but the team is unavailable.`;
  if (team.closed) return `${team.title} isn’t looking for teammates. Your request did not go through.`;
  if (participant(record) === participant(team.issue)) {
    return `You are already the captain of ${team.title}. No join request is needed.`;
  }
  const request = team.applications.get(participant(record));
  if (!request) return `Request #${record.number} was published without a valid application. Check the contribution field and try again.`;
  const reference = record.number === request.issue.number
    ? `Request #${request.issue.number}`
    : `Existing request #${request.issue.number}`;
  return `${reference} for ${team.title} · ${request.status}`;
}

function showJoinReceipt(rawIssues, teams) {
  const feedback = document.getElementById('join-receipt');
  let receipt = new URL(location.href).searchParams.get('join');
  if (!receipt) {
    try { receipt = sessionStorage.getItem('hackathon-join-receipt'); } catch {}
  }
  feedback.hidden = !receipt;
  if (receipt) feedback.textContent = joinReceiptMessage(rawIssues, teams, receipt);
}

function renderWorkflow(rawIssues) {
  const {teams,registrations,participants} = hackathonState(rawIssues);
  const statuses = teamStatuses(teams);
  showJoinReceipt(rawIssues,teams);
  const roster = document.getElementById('workflow-participants');
  roster.replaceChildren();
  if (!participants.size) workflowText('li','No registrations yet.',roster);
  for (const [id,login] of [...participants].sort((a,b)=>a[1].localeCompare(b[1]))) {
    workflowText('li',`@${login} · ${statuses.get(id)?.join(' · ') || 'No team application yet'}`,roster);
  }
  document.getElementById('deadline-status').hidden = submissionsOpen();
  const container = document.getElementById('workflow-teams');
  const status = document.getElementById('workflow-status');
  status.textContent = `${registrations} registered · ${teams.length} ${teams.length===1?'team':'teams'} · ${teams.filter(team=>team.submissions.length).length} with a final submission · ${teams.reduce((total,team)=>total+[...team.applications.values()].filter(request=>request.status==='Pending').length,0)} pending join requests`;
  container.replaceChildren();
  if (!teams.length) {
    workflowText('p','No teams yet. Create a team to get started.',container);
    return statuses;
  }
  for (const team of teams) {
    const details = workflowText('details','',container);
    details.className = 'team-entry';
    details.id = `team-${team.issue.number}`;
    const checkingSubmission = location.hash === `#${details.id}`;
    details.open = teams.length === 1 || checkingSubmission;
    const members = [...team.applications.values()].filter(request => request.status === 'Accepted');
    const roster = [team.issue.user.login,...team.teammates,...members.map(request=>request.issue.user.login)];
    const summary = workflowText('summary',`${team.title} · ${roster.length} ${roster.length === 1 ? 'member' : 'members'}`,details);
    const teamStatus = team.solo ? 'Working solo' : team.closed ? 'Team is set' : 'Looking for teammates';
    workflowText('span',` · ${teamStatus}`,summary);
    if (team.submissions.length) workflowText('span',' · Final submitted',summary);
    const pending = [...team.applications.values()].filter(request=>request.status==='Pending').length;
    if (pending) workflowText('span',` · ${pending} pending`,summary);
    const panel = workflowText('div','',details);
    panel.className = 'team-detail';
    workflowText('p',`Captain: @${team.issue.user.login}`,panel);
    workflowText('p',team.issue.body || '',panel).className = 'post-text';
    workflowText('p',`Roster: ${roster.map(name=>'@'+name).join(', ')}`,panel);
    const actions = workflowText('div','',panel);
    actions.className='actions';
    if (!team.closed) {
      workflowButton('Request to join',()=>openWorkflowForm('Join',team),actions);
    }
    workflowButton('Post progress',()=>openWorkflowForm('Progress',team),actions);
    if (!team.submissions.length) {
      if (submissionsOpen()) {
        workflowButton('Submit final project',()=>openWorkflowForm('Final',team),actions,'primary');
        workflowText('span',`Only @${team.issue.user.login} can submit for this team.`,actions).className = 'note';
      } else {
        workflowText('span','Final submissions closed',actions);
      }
    }
    workflowLink('Team thread',issueLink(team.issue.number),actions);
    if (!team.submissions.length && team.submissionProblem) {
      const {issue,reason} = team.submissionProblem;
      const message = workflowText('p','',panel);
      message.className = 'note';
      workflowLink(`Submission #${issue.number}`,issueLink(issue.number),message);
      message.append(` needs attention. ${reason}`);
    }
    if (team.applications.size) workflowText('h4','Join requests',panel);
    for (const request of team.applications.values()) {
      const row = workflowText('div','',panel);
      row.className='workflow-row';
      workflowLink(`@${request.issue.user.login} · ${request.status}`,issueLink(request.issue.number),row);
      if (request.status === 'Pending') {
        const applicant = `@${request.issue.user.login}`;
        const reference = request.issue.number;
        workflowLink('Accept (captain)',recordDraft('Accept',`${team.title} (#${team.issue.number}) — Accepted ${request.issue.user.login}`,reference,
          `${applicant}, your request #${reference} to join team #${team.issue.number} was accepted.`),row);
        workflowLink('Decline (captain)',recordDraft('Decline',`${team.title} (#${team.issue.number}) — Declined ${request.issue.user.login}`,reference,
          `${applicant}, your request #${reference} to join team #${team.issue.number} was declined.`),row);
      }
    }
    if (team.progress.length) workflowText('h4','Progress',panel);
    for (const update of [...team.progress].reverse()) {
      workflowLink(update.title,issueLink(update.issue.number),workflowText('div','',panel));
    }
    if (team.submissions.length) {
      workflowText('h4','Final submissions',panel);
      workflowText('p','To make a correction, select Edit submission and choose Edit from the issue menu on GitHub. Save your changes, then select Refresh teams here.',panel).className = 'note';
    }
    for (const entry of [...team.submissions].reverse()) {
      const row = workflowText('div','',panel);
      row.className='workflow-row';
      workflowText('strong',entry.title,row);
      workflowLink(`Receipt #${entry.issue.number} · ${new Date(entry.issue.created_at).toLocaleString()}`,issueLink(entry.issue.number),row);
      workflowLink('Edit submission',issueLink(entry.issue.number),row).className = 'outline';
      if (entry.repository) workflowLink('Repository',entry.repository,row);
      if (entry.demo) workflowLink('Demo',entry.demo,row);
    }
    if (checkingSubmission && !team.submissions.length && !team.submissionProblem) {
      workflowText('p','No final submission appears for this team yet. If you just submitted it on GitHub, try refreshing the board.',panel).className = 'note';
      workflowButton('Refresh teams',()=>document.getElementById('refresh-workflow').click(),panel);
    }
  }
  if (/^#team-[1-9]\d*$/.test(location.hash)) {
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
  return statuses;
}

document.getElementById('create-team').onclick = () => openWorkflowForm('Team');
