"use strict";
import {initializeShelfManagement} from '../tools/shelf-management.mjs';
import {createCatalogueModel} from '../tools/catalogue-model.mjs?v=20261123';

const $ = id => document.getElementById(id);
let books = [];
let allBooks = [];
let studyEditions = new Map();
let management;
let managementReady;
let currentCards = new WeakMap();
const getManagement=()=>managementReady||=initializeShelfManagement({
  onChange:removed=>{books=allBooks.filter(book=>!removed.has(book.id));refreshCatalogue();},
  onModeChange:()=>{currentCards = new WeakMap(); if(loaded)render();}
}).then(value=>management=value);
let model;
let categoryGroups=[];
let categories = new Map();
let subcategories = [];
let loaded = false;
let loading = false;
let state = { q: "", group: "", cat: "all", subcat: "", tag: "", format: "all", sort: "default" };
const bookCategories=book=>book.cats||[book.cat];
const bookSubcategories=book=>book.subcats||(book.subcat?[book.subcat]:[]);
const inCategory=(book,cat)=>cat==='all'||bookCategories(book).includes(cat);

function protectedOwnerURL(value) {
  if (typeof value !== 'string') throw new Error('Missing owner link');
  const url = new URL(value);
  if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash ||
      !/^\/Nicole8206929\/study-materials-originals\/(?:blob\/|raw\/|releases\/(?:tag|download)\/)/.test(url.pathname) ||
      decodeURIComponent(url.pathname).split('/').some(part => part === '..' || /[\x00-\x1f]/.test(part))) {
    throw new Error('Unprotected owner link rejected');
  }
  return url.href;
}

async function loadStudyEditions(signal) {
  try {
    const response = await fetch('study-editions.json', {signal, cache: 'no-cache'});
    if (!response.ok) return new Map();
    const data = await response.json();
    if (data.version !== 1 || !data.books) return new Map();
    const editions = new Map();
    for (const [id, items] of Object.entries(data.books)) {
      if (!Array.isArray(items)) continue;
      const validItems = [];
      for (const item of items) {
        try {
          if (typeof item.title !== 'string' || !item.title.trim() ||
              typeof item.scope !== 'string' || !item.scope.trim() || typeof item.sample !== 'boolean') continue;
          const links = {preview: protectedOwnerURL(item.preview)};
          for (const key of ['pdf','original','combined','answers','source']) {
            if (item[key] !== undefined) links[key] = protectedOwnerURL(item[key]);
          }
          if (!links.pdf && (!links.answers || links.combined) && !links.source) continue;
          validItems.push({title: item.title, scope: item.scope, sample: item.sample, links});
        } catch { /* A malformed attachment must not prevent access to the book. */ }
      }
      if (validItems.length) editions.set(id, validItems);
    }
    return editions;
  } catch {
    return new Map();
  }
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function previewURL(path) {
  if (typeof path !== "string" || !/^previews\/[A-Za-z0-9_-]+\/page-\d{3}\.webp$/.test(path)) throw new Error("Invalid preview path");
  return new URL(path, new URL("./", location.href)).href;
}

function validateBook(book) {
  if (!book || ["id", "title", "author", "cat", "catName", "desc"].some(key => typeof book[key] !== "string" || !book[key].trim())) throw new Error("Invalid catalogue entry");
  if (book.searchTitles !== undefined && (!Array.isArray(book.searchTitles) || book.searchTitles.some(title => typeof title !== "string"))) throw new Error("Invalid search titles");
  if (!Array.isArray(book.tags) || book.tags.some(tag => typeof tag !== "string")) throw new Error("Invalid tags");
  if(book.cats!==undefined&&(!Array.isArray(book.cats)||!book.cats.length||book.cats[0]!==book.cat||book.cats.some(c=>typeof c!=='string')||new Set(book.cats).size!==book.cats.length))throw new Error('Invalid category memberships');
  if(book.subcats!==undefined&&(!Array.isArray(book.subcats)||book.subcats.some(s=>typeof s!=='string')||new Set(book.subcats).size!==book.subcats.length||(book.subcat&&book.subcats[0]!==book.subcat)))throw new Error('Invalid subcategory memberships');
  if (!["PDF", "EPUB"].includes(book.format)) throw new Error("Invalid format");
  if (book.file || book.url || book.downloadUrl) throw new Error("Public catalogue must not expose originals");
  if (book.ownerAccess) {
    if (book.ownerAccess.provider !== 'github-private') throw new Error('Invalid owner access');
    protectedOwnerURL(book.ownerAccess.view);
    protectedOwnerURL(book.ownerAccess.download);
  }
  if (!book.preview || !Array.isArray(book.preview.images) || !book.preview.images.length || book.preview.images.length > 20) throw new Error("Invalid preview");
  return { ...book, format: book.format.toLowerCase(), previewImages: book.preview.images.map(previewURL) };
}

async function loadBooks() {
  if (loading) return;
  loading = true;
  $("loadError").hidden = true;
  $("emptyState").hidden = true;
  $("books").setAttribute("aria-busy", "true");
  $("stats").textContent = "正在加载资料…";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const editionsRequest = loadStudyEditions(controller.signal);
    const response = await fetch("books.json", { signal: controller.signal, cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.books)) throw new Error("Invalid catalogue");
    allBooks = data.books.map(validateBook);
    studyEditions = await editionsRequest;
    await getManagement();
    const removed=await management.visibility();
    books = allBooks.filter(book=>!removed.has(book.id));
    if (new Set(books.map(book => book.id)).size !== books.length) throw new Error("Duplicate IDs");
    model=createCatalogueModel(data);
    categoryGroups=data.categoryGroups||[];
    const declared = data.categories || [];
    if (!Array.isArray(declared) || declared.some(category => !category || typeof category.id !== "string" || category.id === "all" || !category.id.trim() || typeof category.name !== "string" || !category.name.trim())) throw new Error("Invalid categories");
    categories = new Map(declared.map(category => [category.id, category.name]));
    subcategories = data.subcategories || [];
    if (!Array.isArray(subcategories) || subcategories.some(s=>!s.id||!s.name||!categories.has(s.parent))) throw new Error('Invalid subcategories');
    if (categories.size !== declared.length) throw new Error("Duplicate category IDs");
    books.forEach(book => { if (!categories.has(book.cat)) categories.set(book.cat, book.catName); });
    books.forEach(book=>{
      if(bookCategories(book).some(c=>!categories.has(c))||bookSubcategories(book).some(child=>!subcategories.some(s=>s.id===child&&bookCategories(book).includes(s.parent))))throw new Error('Invalid book classification');
    });
    loaded = true;
    readState();
    $("tagDetails").open=Boolean(state.tag);
    syncSubjectPanel();
    saveState();
    renderCategories();
    renderSubcategories();
    renderTags();
    render();
    updateSummary();
  } catch {
    if(!management)managementReady=null;
    $("loadError").hidden = false;
    $("stats").textContent = "资料加载失败";
    $("totalSummary").textContent = "书架暂时无法加载";
    $("books").replaceChildren();
  } finally {
    clearTimeout(timeout);
    loading = false;
    $("books").setAttribute("aria-busy", "false");
  }
}

function refreshCatalogue(){
  if (!validTag()) state.tag = '';
  renderCategories();renderSubcategories();renderTags();render();saveState();
  updateSummary();
}
function updateSummary(){
  $("totalSummary").textContent = books.length + " 份资料 · " + categories.size + " 个学科";
}

function validTag() {
  return !state.tag || books.some(model.filterFor({group:state.group, cat:state.cat, subcat:state.subcat, tag:state.tag}));
}

function readState() {
  const params = new URL(location.href).searchParams;
  state = { q: params.get("q") || "", group: params.get("group") || "", cat: params.get("cat") || "all", subcat: params.get('subcat') || '', tag: params.get("tag") || "", format: params.get("format") || "all", sort: params.get("sort") || "default" };
  state=model.normalizeState(state);
  if (!validTag()) state.tag = "";
  $("search").value = state.q;
  $("format").value = state.format;
  $("sort").value = state.sort;
}

function saveState(push = false) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(state)) {
    if (!value || value === "all" || value === "default") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (url.href === location.href) return;
  try {
    if (push) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  } catch { /* Filtering also works when browser history is unavailable. */ }
}

function filterButton(text, value, className, selected, onClick) {
  const button = node("button", className, text);
  button.type = "button";
  button.dataset.value = value;
  button.setAttribute("aria-pressed", String(selected));
  button.addEventListener("click", onClick);
  return button;
}

function selectSubject(group, cat, sourceHub = "") {
  Object.assign(state, {group, cat, subcat:"", tag:""});
  $("tagSearch").value = "";
  const mobile = matchMedia("(max-width: 800px)").matches;
  if (mobile) $("subjectDetails").open = Boolean(group);
  renderCategories();
  renderSubcategories();
  renderTags();
  render();
  saveState(true);
  if (sourceHub) {
    [...$("subjectHubs").children].find(button => button.dataset.group === sourceHub)?.focus({preventScroll:true});
  } else if (mobile) {
    $("subjectDetails").querySelector("summary").focus({preventScroll:true});
  } else {
    [...$("categories").querySelectorAll("button")].find(button => button.dataset.value === cat)?.focus({preventScroll:true});
  }
}

function renderCategories() {
  const make = (cat, name) => {
    const count = books.filter(book => inCategory(book, cat)).length;
    const button = filterButton(name, cat, "category", !state.group && state.cat === cat, () => selectSubject("", cat));
    button.append(node("span", "category-count", String(count)));
    return button;
  };
  const hubs = [...model.groups.values()].map(group => {
    const count = books.filter(book => model.inGroup(book, group)).length;
    const button = filterButton("", group.id, "subject-hub", state.group === group.id,
      () => selectSubject(state.group === group.id ? "" : group.id, "all", group.id));
    button.dataset.group = group.id;
    button.append(node("span", "hub-name", group.name), node("span", "hub-count", count + " 份"));
    return button;
  });
  $("subjectHubs").replaceChildren(...hubs);
  const seen = new Set();
  const sections = categoryGroups.filter(group => !state.group || group.id === state.group).map(group => {
    const section = node("div", "category-group");
    section.append(node("h2", "", group.name));
    const list = node("div", "category-list");
    for (const cat of group.ids) {
      if (categories.has(cat) && !seen.has(cat)) {
        list.append(make(cat, categories.get(cat)));
        seen.add(cat);
      }
    }
    section.append(list);
    return section;
  });
  const other = state.group ? [] : [...categories].filter(([cat]) => !seen.has(cat)).map(([cat, name]) => make(cat, name));
  $("categories").replaceChildren(make("all", "全部资料"), ...sections, ...other);
}

function renderSubcategories() {
  const choices=subcategories.filter(s=>s.parent===state.cat);
  $('subcategorySection').hidden=!choices.length;
  if (choices.length) $('subcategoryTitle').textContent = categories.get(state.cat) + '小分类';
  $('subcategories').replaceChildren(...[{id:'',name:'全部'},...choices].map(s=>{
    const count=books.filter(b=>inCategory(b,state.cat)&&(!s.id||bookSubcategories(b).includes(s.id))).length;
    return filterButton(`${s.name} ${count}`,s.id,'tag-chip subcategory',state.subcat===s.id,()=>{
      state.subcat=s.id;state.tag='';renderSubcategories();renderTags();render();saveState(true);
    });
  }));
}

function renderTags() {
  const query = $("tagSearch").value.trim();
  const allGroups = model.tagGroups(books, state);
  const groups = query ? model.tagGroups(books, state, query) : allGroups;
  const allCount = allGroups.reduce((n, g) => n + g.tags.length, 0);
  $("tagSummary").textContent="按标签细分（"+allCount+"）";
  $("selectedTag").textContent=state.tag||"机构、主题、用途";
  const select=tag=>{
    state.tag=tag;renderTags();render();saveState();
    [...$("tagFilter").querySelectorAll('button')].find(b=>b.dataset.value===tag)?.focus();
  };
  const sections=groups.map(group=>{
    const section=node('section','facet-group');section.append(node('h3','',group.name));
    const list=node('div','facet-options');
    for(const {tag,count}of group.tags){const button=filterButton(tag,tag,'tag-chip',state.tag===tag,()=>select(tag));button.append(node('span','tag-count',String(count)));list.append(button);}
    section.append(list);return section;
  });
  $("tagFilter").replaceChildren(filterButton('全部标签','','tag-chip',!state.tag,()=>select('')),...sections);
  if(!groups.length)$("tagFilter").append(node('p','muted','当前条件下没有匹配的标签。'));
}

function sizeBytes(book) {
  if (Number.isFinite(book.bytes)) return book.bytes;
  const match = String(book.size || "").match(/^([\d.]+)\s*(KB|MB|GB|B)$/i);
  return match ? Number(match[1]) * 1024 ** ({ B: 0, KB: 1, MB: 2, GB: 3 }[match[2].toUpperCase()]) : 0;
}

function ownerLink(href, label, className, title) {
  const link = node('a', className, label);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', `${label}《${title}》（GitHub 验证权限）`);
  return link;
}

function studyEditionSection(edition) {
  const section = node('section', 'study-edition');
  const title = node('h4', '', edition.title);
  if (edition.sample) title.append(node('span', 'study-edition-sample', '样稿'));
  const links = node('div', 'study-edition-downloads');
  if (edition.links.original) {
    links.append(ownerLink(edition.links.original, '下载本份原件', '', edition.title));
  }
  if (edition.links.pdf) {
    links.append(ownerLink(edition.links.pdf, '下载 LaTeX 重排', 'study-edition-primary', edition.title));
  }
  if (edition.links.answers) {
    links.append(ownerLink(edition.links.answers, '下载参考答案', edition.links.pdf ? '' : 'study-edition-primary', edition.title));
  }
  if (edition.links.source) {
    links.append(ownerLink(edition.links.source, '下载源码（ZIP）', edition.links.pdf || edition.links.answers ? '' : 'study-edition-primary', edition.title));
  }
  const extras = node('div', 'study-edition-extras');
  const previewLabel = edition.links.pdf ? '预览重排' : edition.links.answers ? '预览题解' : '查看文件目录';
  extras.append(ownerLink(edition.links.preview, previewLabel, '', edition.title));
  if (edition.links.combined) {
    extras.append(ownerLink(edition.links.combined, '下载原件与重排合订', '', edition.title));
  }
  section.append(title, node('p', 'study-edition-scope', edition.scope), links, extras);
  return section;
}

function bookCard(book) {
  const card = node("article", "book");
  card.dataset.id = book.id;
  card.dataset.subject=book.cat;
  const top = node("div", "book-top");
  top.append(node("span","",bookCategories(book).map(c=>categories.get(c)||book.catName).join(' / ')));
  const meta = node("div", "meta");
  const labels = [book.format.toUpperCase(), book.size];
  if (Number.isInteger(book.pages) && book.pages > 0 && book.format === "pdf") labels.push(`${book.pages} 页`);
  if (book.year) labels.push(String(book.year));
  meta.append(...labels.filter(Boolean).map(label => node("span", "", label)));
  const actions = node("div", "actions");
  const preview = node("button", "view", book.preview.kind === "title-card" ? "查看题名卡" : `试读 ${book.previewImages.length} 页`);
  preview.type = "button";
  preview.setAttribute("aria-label", `${preview.textContent}《${book.title}》`);
  preview.addEventListener("click", () => previewBook(book));
  actions.append(preview);
  if (book.ownerAccess) {
    const editions = studyEditions.get(book.id) || [];
    const sourcesOnly = editions.length > 0 && editions.every(edition => edition.links.source && !edition.links.pdf && !edition.links.answers);
    const originals = node("details", "owner-originals");
    originals.open = Boolean(management?.canManage);
    originals.append(node("summary", "", sourcesOnly ? "本人PDF与源码" : editions.length ? "本人原件与学习版" : "本人原件"));
    const links = node("div", "owner-links");
    links.append(
      ownerLink(book.ownerAccess.view, '查看原件', 'owner-view', book.title),
      ownerLink(book.ownerAccess.download, sourcesOnly ? '下载PDF' : editions.length ? '下载原书' : '本人下载', 'owner-download', book.title)
    );
    originals.append(links, ...editions.map(studyEditionSection));
    if (editions.length) actions.classList.add('has-study-editions');
    actions.append(originals);
  }
  if(management?.canManage){
    const remove=node('button','delete-book','删除书籍');remove.type='button';remove.setAttribute('aria-label',`删除《${book.title}》`);remove.addEventListener('click',()=>management.remove(book));actions.append(remove);
  }
  const access = node("div", "book-access");
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
  shape.setAttribute("d", "M7 10V7a5 5 0 0 1 10 0v3M6 10h12v11H6zM12 14v3");
  icon.append(shape);
  access.append(icon,node("span","",book.ownerAccess?"完整原件仅本人可用":"原件待补齐 · 当前仅可试读"));
  const details=node('details','book-details');
  details.append(node('summary','','简介与标签'),node('p','desc',book.desc));
  const bookTags=node('div','book-tags');
  details.addEventListener('toggle', () => {
    if (!details.open || bookTags.childElementCount) return;
    for (const tag of model.tagsOf(book)) {
      const button = filterButton(tag, tag, 'book-tag', false, () => {
        state.tag = tag;
        state.q = $('search').value = $('tagSearch').value = '';
        renderTags(); render(); saveState();
        focusResults();
      });
      bookTags.append(button);
    }
  });
  details.append(bookTags);
  const heading=node('div','book-heading');
  const title = node("h3", "", book.title);
  const edition = /^(.+?)（([^（）]+)）$/u.exec(book.title);
  if (edition) {
    title.replaceChildren(edition[1], node("span", "book-edition", `（${edition[2]}）`));
  }
  heading.append(top, title, node("p", "author", book.author));
  const branches=bookSubcategories(book).map(id=>subcategories.find(s=>s.id===id)?.name).filter(Boolean);
  if(branches.length)heading.append(node('p','book-branches',branches.join(' / ')));
  const cover = node("img", "book-cover");
  cover.alt = "";
  cover.loading = "lazy";
  cover.decoding = "async";
  cover.width = 72;
  cover.height = 96;
  cover.addEventListener("error", () => cover.remove(), {once: true});
  cover.src = book.previewImages[0];
  const identity = node("div", "book-identity");
  identity.append(heading, cover);
  card.append(identity, meta, details, access, actions);

  return card;
}

function render() {
  if (!loaded) return;
  const filtered = books.filter(model.filterFor(state));
  if(state.sort==='default'){
    const rank=[...categories.keys()];
    filtered.sort((a,b)=>(state.cat==='all'?rank.indexOf(a.cat)-rank.indexOf(b.cat):0)||a.title.localeCompare(b.title,'zh-CN'));
  }
  if (state.sort === "title") filtered.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  if (state.sort === "year") filtered.sort((a, b) => (b.year || 0) - (a.year || 0));
  if (state.sort === "size") filtered.sort((a, b) => sizeBytes(a) - sizeBytes(b));
  $("books").replaceChildren(...filtered.map(book => {
    if (!currentCards.has(book)) currentCards.set(book, bookCard(book));
    return currentCards.get(book);
  }));
  $("emptyState").hidden = filtered.length !== 0;
  const emptyCategory = state.cat !== "all" && !books.some(book => inCategory(book,state.cat));
  const emptySubcategory=state.subcat&&!books.some(b=>inCategory(b,state.cat)&&bookSubcategories(b).includes(state.subcat));
  $("emptyStateTitle").textContent = emptySubcategory ? `${subcategories.find(s=>s.id===state.subcat)?.name}暂未添加书籍` : emptyCategory ? `${categories.get(state.cat)}暂未添加书籍` : "还没有找到匹配的资料";
  $("emptyStateHint").textContent = emptyCategory ? "分类已建立，添加对应书籍后会显示在这里。" : "试试更短的关键词，或重置分类、格式和标签。";
  $("stats").textContent = filtered.length === books.length ? "共 " + books.length + " 份" : filtered.length + " 份结果，共 " + books.length + " 份资料";
  const categoryName = model.groups.get(state.group)?.name || categories.get(state.cat) || '全部资料';
  $("currentCategory").textContent=categoryName;
  const uploadLink = new URL("upload.html", location.href);
  if (state.cat !== "all") uploadLink.searchParams.set("cat", state.cat);
  if (state.subcat) uploadLink.searchParams.set("subcat", state.subcat);
  document.querySelector(".owner-entry").href = uploadLink.href;
  $("resultsTitle").textContent=state.subcat?categoryName+" / "+subcategories.find(s=>s.id===state.subcat).name:categoryName;
  const active=[];
  const add=(label,key)=>active.push(filterButton(label+" ×",key,'active-filter',false,()=>{
    state[key]=key==='cat'||key==='format'?'all':key==='sort'?'default':'';
    if(key==='cat'){state.subcat='';state.tag='';}if(key==='subcat')state.tag='';
    $("search").value=state.q;$("format").value=state.format;$("sort").value=state.sort;
    renderCategories();renderSubcategories();renderTags();render();saveState();focusResults();
  }));
  if (state.group) add(model.groups.get(state.group).name, 'group');
  if (state.cat !== 'all') add(categories.get(state.cat), 'cat');
  if (state.subcat) add(subcategories.find(s => s.id === state.subcat).name, 'subcat');
  if(state.q)add("搜索："+state.q,'q');
  if(state.tag)add(state.tag,'tag');
  if(state.format!=='all')add(state.format.toUpperCase(),'format');
  $("activeFilters").replaceChildren(...active);$("activeFilters").hidden=!active.length;
}

function previewBook(book) {
  $("previewTitle").textContent = book.title;
  const titleCard = book.preview.kind === "title-card";
  $("previewHelp").textContent = titleCard ? "这份资料只有一页，访客可查看题名卡。完整原件仅本人可用。" : `当前展示前 ${book.previewImages.length} 页试读，完整原件已锁定。`;
  $("previewPages").replaceChildren(...book.previewImages.map((url, index) => {
    const figure = node("figure", "preview-page");
    const picture = node("img", "");
    picture.src = url;
    picture.alt = titleCard ? `《${book.title}》题名卡` : `《${book.title}》试读第 ${index + 1} 页`;
    picture.loading = index ? "lazy" : "eager";
    picture.decoding = "async";
    picture.addEventListener("error", () => { picture.hidden = true; figure.append(node("p", "", "此页暂时无法加载，请检查网络后重新打开试读。")); }, { once: true });
    figure.append(picture, node("figcaption", "", titleCard ? "书目题名卡" : `第 ${index + 1} 页 · 试读`));
    return figure;
  }));
  $("previewModal").showModal();
  $("previewPages").scrollTop = 0;
  $("previewClose").focus();
}

$("previewClose").addEventListener("click", () => $("previewModal").close());
$("previewModal").addEventListener("close", () => $("previewPages").replaceChildren());
$("previewModal").addEventListener("click", event => {
  if (event.target !== $("previewModal")) return;
  const rect = event.target.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close();
});
$("search").addEventListener("input", event => { state.q = event.target.value; renderTags();render(); saveState(); });
function focusResults() {
  $("resultsTitle").focus({preventScroll:true});
  $("resultsTitle").scrollIntoView({block:"start"});
}
$("catalogSearch").addEventListener("submit", event => {
  event.preventDefault();
  focusResults();
});
$("clearSearch").addEventListener("click", () => { state.q = ""; $("search").value = ""; renderTags();render(); saveState(); $("search").focus(); });
for (const id of ["format", "sort"]) $(id).addEventListener("change", event => { state[id] = event.target.value; renderTags();render(); saveState(); });
$("tagSearch").addEventListener("input",renderTags);
function resetFilters() {
  $("tagSearch").value="";
  state = { q: "", group: "", cat: "all", subcat: "", tag: "", format: "all", sort: "default" };
  $("search").value = "";
  $("format").value = "all";
  $("sort").value = "default";
  renderCategories(); renderSubcategories();renderTags(); render(); saveState(); $("search").focus();
}
$("resetFilters").addEventListener("click", resetFilters);
$("emptyReset").addEventListener("click", resetFilters);
$("retryLoad").addEventListener("click", loadBooks);
const narrowScreen=matchMedia('(max-width: 800px)');
function syncSubjectPanel() {
  $('subjectDetails').open = !narrowScreen.matches || Boolean(state.group);
}
narrowScreen.addEventListener('change', syncSubjectPanel);
window.addEventListener("popstate", () => { if (loaded) { readState(); syncSubjectPanel(); renderCategories();renderSubcategories(); renderTags(); render(); } });
loadBooks();
