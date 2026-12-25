(()=>{
'use strict';
const root = document.documentElement;
const discussion = document.querySelector('.post-discussion .giscus');
if (discussion) {
  const client = document.createElement('script');
  client.src = 'https://giscus.app/client.js';
  client.async = true;
  client.crossOrigin = 'anonymous';
  Object.assign(client.dataset, discussion.dataset, {theme: root.dataset.theme});
  discussion.append(client);
}
const theme = document.querySelector('#theme');
const scheme = matchMedia('(prefers-color-scheme: light)');
if(theme){theme.hidden = false;
theme.onclick = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  discussion?.querySelector('iframe')?.contentWindow?.postMessage(
    {giscus: {setConfig: {theme: root.dataset.theme}}}, 'https://giscus.app');
  try { localStorage.theme = root.dataset.theme; } catch {}
};

}
const menu = document.querySelector('.site-head .menu');
const links = document.querySelector('#blog-links');
if (menu && links) {
  const mobile = matchMedia('(max-width:700px)');
  const close = () => menu.setAttribute('aria-expanded','false');
  menu.hidden = false;
  menu.onclick = () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded',String(open));
    if (open) links.querySelector('a').focus({preventScroll:true});
  };
  document.addEventListener('keydown', event => {
    if (event.key==='Escape' && menu.getAttribute('aria-expanded')==='true') {
      close();
      menu.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener('focusin', event => {
    if (!links.contains(event.target) && event.target!==menu) close();
  });
  mobile.addEventListener('change',close);
  function markDestination() {
    for (const link of links.querySelectorAll('a')) {
      if ((link.hash==='#writings' && document.body.matches('.home,.article')) ||
          (!link.hash && link.href===location.href)) link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    }
  }
  addEventListener('hashchange',markDestination);
  markDestination();
}

function tokens() {
  const style = getComputedStyle(root);
  return key => style.getPropertyValue('--' + key).trim();
}

// Build an outline from the live article, including headings added by a post.
function outlineNodes(article){
  const roots=[], stack=[];
  for(const target of article.querySelectorAll('h2,h3,h4,h5,h6,#references')){
    const references=target.id==='references';
    if(target.closest('nav,[hidden]')||(!references&&target.closest('#references')))continue;
    const level=references?2:Number(target.tagName[1]);
    let label='References';
    if(!references){
      const title=target.cloneNode(true);
      title.querySelectorAll('.anchor').forEach(a=>a.remove());
      label=title.textContent.trim();
    }
    if(!label)continue;
    if(!target.id){
      const base=label.toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu,'-').replace(/^-+|-+$/g,'')||'section';
      let id=base, n=1;
      while(document.getElementById(id))id=base+'-'+(++n);
      target.id=id;
    }
    while(stack.length&&stack.at(-1).level>=level)stack.pop();
    const node={target,label,level,children:[]};
    (stack.at(-1)?.children||roots).push(node);
    stack.push(node);
  }
  return roots;
}

function renderOutline(nodes,expanded){
  const tree=document.createDocumentFragment();
  for(const node of nodes){
    const row=document.createElement('div');
    row.className='toc-row';
    const stem=document.createElement('span');
    stem.className='toc-stem';
    stem.setAttribute('aria-hidden','true');
    const link=document.createElement('a');
    link.href='#'+encodeURIComponent(node.target.id);
    link.textContent=node.label;
    row.append(stem);
    if(node.children.length){
      const branch=document.createElement('div'),button=document.createElement('button');
      const body=document.createElement('div'),children=document.createElement('div');
      branch.className='branch';
      button.type='button';
      button.setAttribute('aria-label','Toggle subsections of '+node.label);
      button.setAttribute('aria-expanded',String(expanded.has(node.target.id)));
      body.className='branch-body';
      body.inert=!expanded.has(node.target.id);
      children.className='branches';
      children.append(renderOutline(node.children,expanded));
      body.append(children);
      branch.append(button,link,body);
      row.append(branch);
    }else row.append(link);
    tree.append(row);
  }
  return tree;
}

window.Blog = {tokens};

const filters=document.querySelector('#filters');
if(filters){
  const list=document.querySelector('#series'), rows=[...list.children];
  const search=filters.querySelector('input'), toggle=filters.querySelector('#tag-toggle');
  const panel=filters.querySelector('#tag-panel'), find=panel.querySelector('input');
  const status=document.querySelector('.search-status');
  const tags=entry=>[...entry.querySelectorAll('.tags span')].map(s=>s.textContent);
  const choices=[...new Set(tags(list))].sort().map(tag=>{
    const label=document.createElement('label'), box=document.createElement('input');
    box.type='checkbox';box.value=tag;
    label.append(box,tag);panel.querySelector('[role=group]').append(label);
    return box;
  });
  const descriptions=new Map([...list.querySelectorAll('.entry p')].map(p=>[p,p.textContent]));
  filters.hidden=false;
  function show(open){
    panel.hidden=!open;toggle.setAttribute('aria-expanded',open);
    if(open)find.focus();
  }
  toggle.onclick=()=>show(panel.hidden);
  function dismiss(event){
    if(!panel.hidden&&!panel.contains(event.target)&&event.target!==toggle)show(false);
  }
  document.addEventListener('click',dismiss);
  document.addEventListener('focusin',dismiss);
  filters.onkeydown=e=>{if(e.key==='Escape'&&!panel.hidden){show(false);toggle.focus()}};
  find.oninput=()=>{
    for(const box of choices)box.parentElement.hidden=!box.value.toLowerCase().includes(find.value.trim().toLowerCase());
  };
  status.querySelector('button').onclick=()=>{
    search.value=find.value='';find.oninput();
    choices.forEach(box=>box.checked=false);update();search.focus();
  };
  function excerpt(p,text,q){
    const at=text.toLowerCase().indexOf(q);
    if(!q||at<0){p.textContent=descriptions.get(p);return}
    const mark=document.createElement('mark'), end=at+q.length;
    mark.textContent=text.slice(at,end);
    p.replaceChildren((at>70?'…':'')+text.slice(Math.max(0,at-70),at),mark,
      text.slice(end,end+110)+(text.length>end+110?'…':''));
  }
  function update(){
    const q=search.value.trim().toLowerCase(), selected=choices.filter(b=>b.checked).map(b=>b.value);
    toggle.textContent='Tags · '+selected.length;
    const active=!!(q||selected.length),has=s=>s.toLowerCase().includes(q);
    const ranked=rows.map(row=>{
      const series=row.querySelector('details');
      const parent=series?.querySelector('summary .title').textContent||'';
      let score=0;
      for(const entry of row.querySelectorAll('.entry')){
        const labels=tags(entry),title=entry.querySelector('.title').textContent;
        const p=entry.querySelector('p'), desc=descriptions.get(p);
        const {headings,prose}=entry.dataset;
        const fields=[[title,title.toLowerCase()===q?100:70],[parent,60],
          [labels.join(' '),50],[desc,35],[headings,25],[prose,10]];
        const match=fields.find(([text])=>has(text));
        entry.hidden=!match||(selected.length&&!selected.some(t=>labels.includes(t)));
        if(entry.hidden)continue;
        score=Math.max(score,q?match[1]:1);
        excerpt(p,[desc,prose,headings].find(has)||match[0],q);
      }
      if(series)series.open=!!score&&active;
      row.hidden=!score;return {row,score};
    });
    ranked.sort((a,b)=>b.score-a.score).forEach(({row})=>list.append(row));
    const count=list.querySelectorAll('.entry:not([hidden])').length;
    status.hidden=!active;
    status.querySelector('output').textContent=count+' '+(count===1?'article':'articles');
    document.querySelector('#writings [role=status]').hidden=!!count;
  }
  search.oninput=panel.onchange=update;
  update();
}

// Keep the endnote link as the fallback in browsers without native popovers.
if('showPopover' in HTMLElement.prototype){
  for(const link of document.querySelectorAll('.post sup a.footnote[href^="#"]')){
    const endnote=document.getElementById(link.hash.slice(1));
    if(!endnote)continue;
    const note=document.createElement('div'), button=document.createElement('button');
    note.popover='auto';note.id='preview-'+crypto.getRandomValues(new Uint32Array(1))[0];
    note.textContent=endnote.textContent;
    button.className='plain';button.type='button';button.textContent=link.textContent;
    button.setAttribute('aria-label','Footnote '+link.textContent);
    button.setAttribute('popovertarget',note.id);
    link.closest('.post').append(note);link.replaceWith(button);
  }
}
// Position a footnote beside its citation without hiding the line being read.
for (const button of document.querySelectorAll('sup [popovertarget]')) {
  const note = document.getElementById(button.getAttribute('popovertarget'));
  if (!note || !note.showPopover) continue;
  function position(){
    if (!note.matches(':popover-open')) return;
    const b=button.getBoundingClientRect(), r=note.getBoundingClientRect();
    note.style.margin='0';
    note.style.inset='auto';
    note.style.left=Math.max(12,Math.min(innerWidth-r.width-12,b.left-r.width/2))+'px';
    note.style.top=Math.max(12,b.bottom+10+r.height>innerHeight-12 ? b.top-r.height-10 : b.bottom+10)+'px';
  }
  note.addEventListener('toggle',position);
  addEventListener('resize',position);
  addEventListener('scroll',position,{passive:true});
}
for(const item of document.querySelectorAll('.code .copy')){
  item.setAttribute('aria-label','Copy '+(item.closest('.bar')?.firstElementChild?.textContent||'code'));
}
const post=document.querySelector('.post');
if(post){
  function copyFeedback(control,text,restore,done){
    clearTimeout(control._copyTimer);
    control.textContent=text;
    control.classList.toggle('done',!!done);
    control._copyTimer=setTimeout(()=>{
      control.textContent=restore;
      control.classList.remove('done');
    },1800);
  }
  async function copyLink(control,url,label){
    try{
      await navigator.clipboard.writeText(url);
      copyFeedback(control,'Copied',label);
    }catch{window.prompt('Copy link',url)}
  }
  document.querySelectorAll('.copy-link').forEach(b=>{
    b.hidden=false;b.onclick=()=>copyLink(b,location.href.split('#')[0],'Copy link');
  });
  function addAnchors(){
    for(const h of post.querySelectorAll('h2[id],h3[id],h4[id],h5[id],h6[id]')){
      if(h.querySelector('.anchor'))continue;
      const a=document.createElement('a');
      a.className='anchor';a.href='#'+encodeURIComponent(h.id);
      a.setAttribute('aria-label','Link to '+h.textContent);a.textContent='#';h.append(a);
      a.addEventListener('click',()=>copyLink(a,a.href,'#'));
    }
  }
  function reveal(hash){
    try{decodeURIComponent(hash)}catch{return}
    const target=document.getElementById(decodeURIComponent(hash.slice(1)));if(!target)return;
    let d=target.closest('details');
    while(d){d.open=true;d=d.parentElement.closest('details')}
    requestAnimationFrame(()=>target.scrollIntoView());
  }
  addEventListener('hashchange',()=>reveal(location.hash));
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href^="#"]');
    if(link&&!event.defaultPrevented)reveal(link.hash);
  });
  post.querySelectorAll('.code .copy').forEach(b=>b.onclick=async()=>{
    const pre=b.closest('.code').querySelector('pre');
    const code=pre.querySelector('code')||pre;
    const raw=code.cloneNode(true);
    raw.querySelectorAll('.annotation,.prompt,[data-no-copy]').forEach(el=>el.remove());
    // Block spans are separate lines visually, even without a newline in the source.
    for(const line of raw.querySelectorAll('.linehi,.add,.del,.diffadd,.diffremove')){
      if(line.nextSibling&&!line.textContent.endsWith('\n')&&!line.nextSibling.textContent.startsWith('\n'))
        line.after('\n');
    }
    const commands=[...raw.querySelectorAll('.command')];
    const text=commands.length?commands.map(c=>c.textContent).join('\n'):raw.textContent;
    try{await navigator.clipboard.writeText(text);copyFeedback(b,'Copied','Copy',true)}
    catch{
      if(text===code.textContent){getSelection().selectAllChildren(code);copyFeedback(b,'Selected','Copy')}
      else window.prompt('Copy code',text);
    }
  });
  const panel=document.querySelector('.outline>details');
  if(!panel){addAnchors();return}
  const nav=panel.querySelector('nav'), mobile=matchMedia('(max-width:980px)');
  const up=document.querySelector('.up'), progress=document.querySelector('.outline progress');
  const pct=document.querySelector('#pct');
  let sections=[], buttons=[];
  function table_of_contents(){
    const expanded=new Set(buttons.filter(b=>b.getAttribute('aria-expanded')==='true')
      .map(b=>decodeURIComponent(b.nextElementSibling.hash.slice(1))));
    const nodes=outlineNodes(post);
    addAnchors();
    nav.replaceChildren(renderOutline(nodes,expanded));
    panel.parentElement.hidden=!nodes.length;
    sections=[...nav.querySelectorAll('a')].map(link=>({
      link, target:document.getElementById(decodeURIComponent(link.hash.slice(1)))
    }));
    buttons=[...nav.querySelectorAll('button')];
    current=null;
    finishJump();
    sync();
    return nav;
  }
  let current, destination, settle;

  function expand(button,open){
    button.setAttribute('aria-expanded',String(open));
    button.parentElement.querySelector(':scope > .branch-body').inert=!open;
  }
  function highlight(){
    // A collapsed branch represents its hidden current descendant.
    let link=current?.link;
    while(link?.closest('.branch-body[inert]')){
      link=link.closest('.branch-body[inert]').parentElement.querySelector(':scope > a');
    }
    nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
    if(!link)return;
    link.setAttribute('aria-current','location');
    if(!panel.open||mobile.matches)return;
    const item=link.getBoundingClientRect(), bounds=nav.getBoundingClientRect();
    if(item.top<bounds.top)nav.scrollTop+=item.top-bounds.top;
    else if(item.bottom>bounds.bottom)nav.scrollTop+=item.bottom-bounds.bottom;
  }
  function select(section,force=false){
    if(!section||(!force&&section===current))return;
    current=section;
    // Reveal ancestors, collapse branches outside the current section and leave
    // the current section's own toggle alone.
    for(const button of buttons){
      const body=button.parentElement.querySelector(':scope > .branch-body');
      if(body.contains(section.link)) expand(button,true);
      else if(button.nextElementSibling!==section.link) expand(button,false);
    }
    highlight();
  }
  nav.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    expand(button,button.getAttribute('aria-expanded')!=='true');
    highlight();
  });
  // Vim-style movement inside the outline. The global handler ignores events
  // that this one has already handled.
  let pendingTocG=0;
  function visibleTocLinks(){
    return sections.map(section=>section.link)
      .filter(link=>!link.closest('[inert]')&&link.getClientRects().length);
  }
  function focusTocLink(link){
    if(!link)return;
    link.focus({preventScroll:true});
    if(!panel.open||mobile.matches)return;
    const item=link.getBoundingClientRect(), bounds=nav.getBoundingClientRect();
    if(item.top<bounds.top)nav.scrollTop+=item.top-bounds.top;
    else if(item.bottom>bounds.bottom)nav.scrollTop+=item.bottom-bounds.bottom;
  }
  function focusExpandedTocLink(link){
    if(!link)return;
    focusTocLink(link);
    if(document.activeElement===link)return;
    // A freshly opened branch is still visibility:hidden during its first
    // transition frame, so retry once the reveal has started.
    const retry=()=>{
      if(!link.isConnected||link.closest('[inert]'))return;
      const active=document.activeElement;
      if(active===link||(active!==document.body&&!panel.contains(active)))return;
      focusTocLink(link);
    };
    requestAnimationFrame(()=>requestAnimationFrame(retry));
    setTimeout(retry,80);
  }
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
    if(!panel.open)return;
    const summary=panel.querySelector('summary');
    if(!nav.contains(event.target)&&event.target!==summary)return;
    const links=visibleTocLinks();
    if(!links.length)return;
    const active=links.indexOf(document.activeElement), link=active<0?null:links[active];
    if(event.key!=='g'&&pendingTocG){clearTimeout(pendingTocG);pendingTocG=0}
    switch(event.key){
      case 'j':
        focusTocLink(links[active<0?0:Math.min(active+1,links.length-1)]);
        break;
      case 'k':
        focusTocLink(links[active<0?links.length-1:Math.max(active-1,0)]);
        break;
      case 'g':
        if(pendingTocG){clearTimeout(pendingTocG);pendingTocG=0;focusTocLink(links[0])}
        else pendingTocG=setTimeout(()=>pendingTocG=0,700);
        break;
      case 'G':
        focusTocLink(links.at(-1));
        break;
      case 'h': {
        if(!link)return;
        const branch=link.closest('.branch');
        if(!branch)return;
        const parent=branch.querySelector(':scope > a'), button=branch.querySelector(':scope > button');
        if(parent===link&&button.getAttribute('aria-expanded')!=='true'){
          const outer=link.closest('.branch-body')?.closest('.branch');
          if(outer)focusTocLink(outer.querySelector(':scope > a'));
          break;
        }
        expand(button,false);
        highlight();
        if(parent!==link)focusTocLink(parent);
        break;
      }
      case 'l': {
        if(!link||!link.parentElement.classList.contains('branch'))return;
        const branch=link.parentElement, button=branch.querySelector(':scope > button');
        if(button.getAttribute('aria-expanded')!=='true'){
          expand(button,true);
          highlight();
        }
        focusExpandedTocLink(branch.querySelector(':scope > .branch-body a'));
        break;
      }
      default:
        return;
    }
    event.preventDefault();
  });
  function adapt(){
    panel.open=!mobile.matches;
    const series=post.querySelector('.series-nav details');
    if(series)series.open=!mobile.matches;
    highlight();
  }
  adapt();
  mobile.addEventListener('change',adapt);
  panel.addEventListener('toggle',highlight);
  nav.addEventListener('transitionend',event=>{
    if(event.propertyName==='grid-template-rows')highlight();
  });
  requestAnimationFrame(()=>nav.classList.add('ready'));
  nav.addEventListener('click',event=>{
    const link=event.target.closest('a');
    if(!mobile.matches||!link)return;
    panel.open=false;
    // The article moves up as the mobile tree closes. Align after it settles.
    const closing=panel.getAnimations({subtree:true}).filter(a=>a.transitionProperty==='block-size');
    if(closing.length)Promise.allSettled(closing.map(a=>a.finished)).then(()=>{
      if(!panel.open&&location.hash===link.hash)reveal(link.hash);
    });
  });
  up.onclick=()=>scrollTo(0,0);

  // Keep explicit navigation authoritative during smooth scrolling and when
  // several headings share the same final scroll position near the page end.
  function finishJump(){
    clearTimeout(settle);
    destination=null;
  }
  function jump(hash){
    finishJump();
    destination=sections.find(section=>section.link.hash===hash);
    if(!destination)return;
    select(destination,true);
    settle=setTimeout(finishJump,350);
  }
  addEventListener('hashchange',()=>jump(location.hash));
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href^="#"]');
    if(link&&!event.defaultPrevented)jump(link.hash);
  });
  addEventListener('wheel',finishJump,{passive:true});
  addEventListener('touchstart',finishJump,{passive:true});
  addEventListener('keydown',finishJump);
  function sync(){
    const bottom=post.getBoundingClientRect().bottom;
    const end=Math.min(root.scrollHeight-innerHeight,scrollY+bottom-innerHeight);
    const percent=Math.max(0,Math.min(100,Math.round(100*scrollY/Math.max(1,end))));
    progress.value=percent;
    pct.textContent=percent+'% read';
    up.classList.toggle('show',scrollY>400);
    if(destination){
      clearTimeout(settle);
      settle=setTimeout(finishJump,180);
      return;
    }
    const visible=sections.filter(({target})=>target.getClientRects().length);
    const atEnd=scrollY>0&&scrollY>=end-1;
    const threshold=atEnd?innerHeight:Math.min(150,innerHeight*.25);
    select(visible.filter(({target})=>target.getBoundingClientRect().top<=threshold).at(-1)||visible[0]);
  }
  window.table_of_contents=Blog.table_of_contents=table_of_contents;
  table_of_contents();
  if(location.hash){reveal(location.hash);jump(location.hash)}
  addEventListener('scroll',sync,{passive:true});
  addEventListener('resize',sync);
  new ResizeObserver(sync).observe(post);
}

// Shared keyboard navigation: Vim movement, link hints, local find and help.
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const isEditable=target=>target instanceof Element&&
  (target.isContentEditable||target.matches('input,textarea,select'));
let pendingPageG=0, hints=null, find=null, help=null;

function scrollByKeys(amount){
  scrollBy({top:amount,behavior:'instant'});
}
function clearPendingPageG(){
  if(!pendingPageG)return;
  clearTimeout(pendingPageG);
  pendingPageG=0;
}
function focusSiteSearch(){
  if(!document.body.classList.contains('home'))return false;
  const input=document.querySelector('#filters input[type=search]');
  if(!input)return false;
  input.focus({preventScroll:true});
  input.select();
  input.scrollIntoView({block:'center',behavior:reduceMotion.matches?'auto':'smooth'});
  return true;
}

function findScope(){
  return document.querySelector('.post')||document.querySelector('.about')||
    document.querySelector('main');
}
function collectFindRanges(scope,query){
  if(!scope||!query)return [];
  const needle=query.toLocaleLowerCase(), ranges=[];
  const walker=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT,{
    acceptNode(node){
      if(!node.nodeValue.trim())return NodeFilter.FILTER_REJECT;
      const parent=node.parentElement;
      if(!parent||parent.closest(
        '.find-bar,.link-hints,.keys-help,.outline,.site-head,.site-foot,.up,.anchor,'+
        'script,style,noscript,[hidden],[inert],[aria-hidden=true]'))
        return NodeFilter.FILTER_REJECT;
      if(parent.checkVisibility&&!parent.checkVisibility({
        checkOpacity:false,checkVisibilityCSS:true
      }))return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const text=node.nodeValue.toLocaleLowerCase();
    for(let at=text.indexOf(needle);at>=0;at=text.indexOf(needle,at+needle.length)){
      const range=document.createRange();
      range.setStart(node,at);
      range.setEnd(node,at+needle.length);
      ranges.push(range);
    }
  }
  return ranges;
}
function clearFindHighlights(){
  if(globalThis.CSS?.highlights){
    CSS.highlights.delete('find-match');
    CSS.highlights.delete('find-current');
  }
}
function paintFindHighlights(){
  if(!find.ranges.length||!('Highlight' in window)||!CSS.highlights){
    clearFindHighlights();
    return;
  }
  CSS.highlights.set('find-match',new Highlight(...find.ranges));
  CSS.highlights.set('find-current',new Highlight(find.ranges[find.index]));
}
function showFindMatch(index){
  if(!find.ranges.length){
    find.index=0;
    find.count.textContent='0/0';
    clearFindHighlights();
    return;
  }
  find.index=(index+find.ranges.length)%find.ranges.length;
  paintFindHighlights();
  find.count.textContent=(find.index+1)+'/'+find.ranges.length;
  const rect=find.ranges[find.index].getBoundingClientRect();
  if(rect.width||rect.height)scrollBy({
    top:rect.top-innerHeight/2+rect.height/2,
    behavior:reduceMotion.matches?'auto':'smooth'
  });
}
function updateFind(){
  find.ranges=collectFindRanges(find.scope,find.input.value);
  find.index=0;
  showFindMatch(0);
}
function createFind(){
  const bar=document.createElement('div'), input=document.createElement('input'),
    count=document.createElement('output'), prev=document.createElement('button'),
    next=document.createElement('button'), close=document.createElement('button');
  bar.className='find-bar';
  bar.hidden=true;
  bar.setAttribute('role','search');
  bar.setAttribute('aria-label','Find on this page');
  input.type='search';
  input.placeholder='Find on this page';
  input.setAttribute('aria-label','Find on this page');
  input.autocomplete='off';
  input.spellcheck=false;
  count.className='find-count';
  count.setAttribute('aria-live','polite');
  count.textContent='0/0';
  prev.type=next.type=close.type='button';
  prev.className=next.className=close.className='plain';
  prev.textContent='↑';
  next.textContent='↓';
  close.textContent='×';
  prev.setAttribute('aria-label','Previous match');
  next.setAttribute('aria-label','Next match');
  close.setAttribute('aria-label','Close find');
  bar.append(input,count,prev,next,close);
  document.body.append(bar);
  find={bar,input,count,scope:findScope(),ranges:[],index:0,previous:null};
  input.addEventListener('input',updateFind);
  input.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      event.preventDefault();
      closeFind();
    }else if(event.key==='Enter'){
      event.preventDefault();
      showFindMatch(find.index+(event.shiftKey?-1:1));
    }
  });
  prev.onclick=()=>showFindMatch(find.index-1);
  next.onclick=()=>showFindMatch(find.index+1);
  close.onclick=closeFind;
}
function openFind(){
  if(!find)createFind();
  find.scope=findScope();
  find.previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  find.bar.hidden=false;
  find.input.value='';
  find.ranges=[];
  find.index=0;
  find.count.textContent='0/0';
  clearFindHighlights();
  find.input.focus({preventScroll:true});
  find.input.select();
}
function closeFind(){
  if(!find)return;
  const active=document.activeElement;
  find.bar.hidden=true;
  find.input.value='';
  find.ranges=[];
  find.index=0;
  find.count.textContent='0/0';
  clearFindHighlights();
  if(active instanceof HTMLElement&&find.bar.contains(active)){
    if(find.previous&&find.previous.isConnected&&find.previous!==document.body)
      find.previous.focus({preventScroll:true});
    else active.blur();
  }
  find.previous=null;
}

function hintLabels(count){
  const letters='asdfghjkl';
  let size=1;
  while(Math.pow(letters.length,size)<count)size++;
  const labels=[];
  for(let i=0;i<count;i++){
    let value=i, label='';
    for(let place=0;place<size;place++){
      label=letters[value%letters.length]+label;
      value=Math.floor(value/letters.length);
    }
    labels.push(label);
  }
  return labels;
}
function closeHints(){
  if(!hints)return;
  removeEventListener('scroll',closeHints,true);
  removeEventListener('resize',closeHints);
  hints.overlay.remove();
  hints=null;
}
function openHints(){
  if(help?.open)return;
  if(find&&!find.bar.hidden)closeFind();
  const elements=[...new Set(document.querySelectorAll(
    'a[href],button:not([disabled]),summary,'+
    'input:not([type=hidden]):not([disabled]),select:not([disabled]),'+
    'textarea:not([disabled]),[role=button]:not([aria-disabled=true])'))]
    .filter(element=>!element.closest('.link-hints,.find-bar,.keys-help')&&
      !element.closest('[inert],[hidden]')&&!element.matches('.anchor')&&
      element.checkVisibility?.({checkOpacity:false,checkVisibilityCSS:true})!==false)
    .filter(element=>{
      const rect=element.getBoundingClientRect();
      return rect.width>0&&rect.height>0&&rect.bottom>0&&rect.top<innerHeight&&
        rect.right>0&&rect.left<innerWidth;
    })
    .sort((a,b)=>{
      const ar=a.getBoundingClientRect(), br=b.getBoundingClientRect();
      return ar.top-br.top||ar.left-br.left;
    });
  if(!elements.length)return;
  const overlay=document.createElement('div'), labels=hintLabels(elements.length);
  overlay.className='link-hints';
  overlay.setAttribute('aria-hidden','true');
  hints={overlay,items:[],typed:''};
  elements.forEach((element,index)=>{
    const rect=element.getBoundingClientRect(), label=document.createElement('span');
    label.className='link-hint';
    label.dataset.target=element.id||'';
    label.textContent=labels[index];
    label.style.left=(rect.left+rect.width/2)+'px';
    label.style.top=(rect.top+Math.min(rect.height/2,14))+'px';
    overlay.append(label);
    hints.items.push({element,label,labelText:labels[index]});
  });
  document.body.append(overlay);
  addEventListener('scroll',closeHints,{capture:true,passive:true});
  addEventListener('resize',closeHints);
}
function showHintLabels(){
  for(const item of hints.items)
    item.label.hidden=!item.labelText.startsWith(hints.typed);
}
function handleHintKey(event){
  if(event.key==='Escape'){
    event.preventDefault();
    closeHints();
    return;
  }
  event.preventDefault();
  if(event.key==='Backspace'){
    hints.typed=hints.typed.slice(0,-1);
    showHintLabels();
    return;
  }
  if(!/^[a-z]$/i.test(event.key))return;
  hints.typed+=event.key.toLowerCase();
  showHintLabels();
  const matches=hints.items.filter(item=>item.labelText.startsWith(hints.typed));
  if(!matches.length){
    hints.typed='';
    showHintLabels();
    return;
  }
  const match=matches.find(item=>item.labelText===hints.typed);
  if(!match)return;
  const element=match.element;
  closeHints();
  if(element.matches('input,select,textarea'))element.focus();
  else element.click();
}

function openHelp(){
  if(!help){
    const dialog=document.createElement('dialog'), head=document.createElement('div'),
      title=document.createElement('h2'), close=document.createElement('button'),
      list=document.createElement('dl');
    const rows=[
      ['j / k','Scroll down / up'],
      ['d / u','Half page down / up'],
      ['gg / G','Top / bottom of page'],
      ['f','Show labels and click a link'],
      ['/','Search writings on home, this page elsewhere'],
      ['j / k in outline','Move between table-of-contents entries'],
      ['h / l in outline','Collapse / expand a table-of-contents branch'],
      ['n / N','Next / previous local find match'],
      ['?','Show keyboard shortcuts'],
      ['Esc','Close hints or search']
    ];
    dialog.className='keys-help';
    dialog.setAttribute('aria-labelledby','keys-help-title');
    head.className='keys-help-head';
    title.id='keys-help-title';
    title.textContent='Keyboard shortcuts';
    close.type='button';
    close.className='plain';
    close.textContent='Close';
    close.onclick=()=>dialog.close();
    head.append(title,close);
    for(const [keys,description] of rows){
      const term=document.createElement('dt'), detail=document.createElement('dd');
      term.textContent=keys;
      detail.textContent=description;
      list.append(term,detail);
    }
    dialog.append(head,list);
    dialog.addEventListener('click',event=>{
      if(event.target===dialog)dialog.close();
    });
    document.body.append(dialog);
    help=dialog;
  }
  if(!help.open)help.showModal();
}

document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
  if(hints){
    handleHintKey(event);
    return;
  }
  if(help?.open)return;
  if(event.key==='Escape'){
    clearPendingPageG();
    if(find&&!find.bar.hidden){
      event.preventDefault();
      closeFind();
    }
    return;
  }
  if(isEditable(event.target))return;
  if(event.key!=='g')clearPendingPageG();
  if(event.repeat&&['g','G','f','/','?'].includes(event.key))return;
  switch(event.key){
    case 'j':
      event.preventDefault();
      scrollByKeys(Math.min(96,innerHeight*.12));
      break;
    case 'k':
      event.preventDefault();
      scrollByKeys(-Math.min(96,innerHeight*.12));
      break;
    case 'd':
      event.preventDefault();
      scrollByKeys(innerHeight*.5);
      break;
    case 'u':
      event.preventDefault();
      scrollByKeys(-innerHeight*.5);
      break;
    case 'g':
      event.preventDefault();
      if(pendingPageG){clearTimeout(pendingPageG);pendingPageG=0;scrollTo({top:0,behavior:'instant'})}
      else pendingPageG=setTimeout(()=>pendingPageG=0,700);
      break;
    case 'G':
      event.preventDefault();
      scrollTo({top:root.scrollHeight,behavior:'instant'});
      break;
    case 'f':
      event.preventDefault();
      openHints();
      break;
    case '/':
      event.preventDefault();
      if(!focusSiteSearch())openFind();
      break;
    case '?':
      event.preventDefault();
      openHelp();
      break;
    case 'n':
      if(find&&!find.bar.hidden&&find.ranges.length){
        event.preventDefault();
        showFindMatch(find.index+1);
      }
      break;
    case 'N':
      if(find&&!find.bar.hidden&&find.ranges.length){
        event.preventDefault();
        showFindMatch(find.index-1);
      }
      break;
  }
});
})();
