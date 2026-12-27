"use strict";
import {guides} from './guides.mjs';
let contents = {};
let replacements = {};

import {initializeShelfManagement} from '../tools/shelf-management.mjs';
import {createCatalogueModel} from '../tools/catalogue-model.mjs?v=20261227';
import {originalBookId, originalEntry} from '../tools/owner-original.mjs';

const $ = id => document.getElementById(id);
let books = [];
let allBooks = [];
let curatedOut = new Set();
let replacementLocations = new Map();
let studyEditions = new Map();
let management;
let managementReady;
let currentCards = new WeakMap();
const pageSize = 24;
const titleOrder = new Intl.Collator("zh-CN", {numeric:true});
let resultLimit = pageSize;
let lastFilters = '';
const expandedFacets = new Set();
const getManagement=()=>managementReady||=initializeShelfManagement({
  onChange:removed=>{setVisibleBooks(removed);refreshCatalogue();},
  onModeChange:()=>{currentCards = new WeakMap(); if(loaded)render();}
}).then(value=>management=value);
let model;
let categoryGroups=[];
let categories = new Map();
let subcategories = [];
let loaded = false;
let loading = false;
const editionLabels = new Map([["retypeset", "有 LaTeX 重排"], ["answers", "有参考答案"]]);
const allFilters = () => ({ q: "", group: "", cat: "all", subcat: "", tag: "", kind: "", saved: "", edition: "all", format: "all", sort: "default" });
let state = allFilters();
const bookCategories=book=>book.cats||[book.cat];
const bookSubcategories=book=>book.subcats||(book.subcat?[book.subcat]:[]);
const inCategory=(book,cat)=>cat==='all'||bookCategories(book).includes(cat);

// View and bookmarks are local preferences. No book names or downloads are stored.
const storagePrefix = 'nicole.study-shelf.';
function preference(key) {
  try { return JSON.parse(localStorage.getItem(storagePrefix + key)); }
  catch { return null; }
}
function remember(key, value) {
  try { localStorage.setItem(storagePrefix + key, JSON.stringify(value)); }
  catch {
    $("collectionNotice").hidden = false;
    $("collectionNotice").textContent = "浏览器未开启本地存储，本次设置仅在当前页面生效。";
  }
}
const savedIds = preference('saved');
const saved = new Set(Array.isArray(savedIds) ? savedIds.filter(id => typeof id === 'string') : []);
const inCollection = book => !state.saved || saved.has(book.id);
window.addEventListener("storage", event => {
  if (!loaded || (event.key !== storagePrefix + "saved" && event.key !== null)) return;
  const ids = preference("saved");
  saved.clear();
  if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string") saved.add(id);
  currentCards = new WeakMap();
  refreshCatalogue();
});
function updateSavedCount() {
  const count = books.filter(book => saved.has(book.id)).length;
  $("favoriteCount").textContent = count ? String(count) : "";
  $("favorites").setAttribute("aria-pressed", String(Boolean(state.saved)));
}
function bookmark(book) {
  const button = node("button", "save-book");
  button.type = "button";
  button.append($("favorites").querySelector("svg").cloneNode(true));
  function sync() {
    const active = saved.has(book.id);
    button.setAttribute("aria-pressed", String(active));
    button.title = active ? "取消收藏" : "收藏到此浏览器";
    button.setAttribute("aria-label", button.title + "《" + book.title + "》");
  }
  sync();
  button.addEventListener("click", () => {
    if (saved.has(book.id)) saved.delete(book.id);
    else saved.add(book.id);
    remember("saved", [...saved]);
    sync();
    updateSavedCount();
    if (state.saved) {
      refreshCatalogue();
      $("resultsTitle").focus({preventScroll:true});
    }
  });
  return button;
}
function setLayout(layout) {
  $("books").dataset.layout = layout;
  $("gridView").setAttribute("aria-pressed", String(layout === "grid"));
  $("listView").setAttribute("aria-pressed", String(layout === "list"));
}
setLayout(preference("layout") || (matchMedia("(max-width:800px)").matches ? "list" : "grid"));
for (const layout of ["grid", "list"]) {
  $(layout + "View").addEventListener("click", event => {
    setLayout(layout);
    if (!event.currentTarget.getClientRects().length) {
      $(layout === "list" ? "gridView" : "listView").focus({preventScroll:true});
    }
    remember("layout", layout);
  });
}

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
    const {provider, view, download} = book.ownerAccess;
    if (provider === 'github-private') {
      protectedOwnerURL(view);
      protectedOwnerURL(download);
    } else if (provider !== 'owner-service' || book.id !== originalBookId ||
               view !== originalEntry('view') || download !== originalEntry('download')) {
      throw new Error('Invalid owner access');
    }
  }
  if (!book.preview || !Array.isArray(book.preview.images) || !book.preview.images.length || book.preview.images.length > 10) throw new Error("Invalid preview");
  return { ...book, format: book.format.toLowerCase(), previewImages: book.preview.images.map(previewURL) };
}

async function loadCuration(signal) {
  const response = await fetch("shelf-curation.json", { signal, cache: "no-cache" });
  if (response.status === 404) return {};
  if (!response.ok) throw new Error("Unable to load shelf curation");
  const { version, excluded } = await response.json();
  if (version !== 1 || !excluded || typeof excluded !== "object" || Array.isArray(excluded)) {
    throw new Error("Invalid shelf curation");
  }
  return excluded;
}

function applyCuration(records, excluded) {
  const byId = new Map(records.map(book => [book.id, book]));
  const locations = new Map();
  if (byId.size !== records.length) throw new Error("Duplicate IDs");
  for (const [id, entry] of Object.entries(excluded)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid curation entry");
    if (entry.replacement !== undefined && (typeof entry.replacement !== "string" || !entry.replacement.trim())) {
      throw new Error("Invalid curation replacement");
    }
    if (entry.location !== undefined && (typeof entry.location !== "string" || !entry.location.trim() || !entry.replacement)) {
      throw new Error("Invalid curation location");
    }
    const original = byId.get(id);
    const target = byId.get(entry.replacement);
    if (!original || !target || Object.hasOwn(excluded, entry.replacement)) continue;
    target.searchTitles = [...new Set([
      ...(target.searchTitles || []), original.title, ...(original.searchTitles || []),
    ])];
    if (entry.location) {
      if (!locations.has(target.id)) locations.set(target.id, []);
      let view;
      try {
        if (entry.view !== undefined) view = protectedOwnerURL(entry.view);
      } catch { /* Keep the location usable if its optional private shortcut is invalid. */ }
      locations.get(target.id).push({ title: original.title, location: entry.location, view });
    }
  }
  curatedOut = new Set(Object.keys(excluded));
  replacementLocations = locations;
}

function setVisibleBooks(removed) {
  books = allBooks.filter(book => !removed.has(book.id) && !curatedOut.has(book.id));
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
    const [response, editions, curation] = await Promise.all([
      fetch("books.json", { signal: controller.signal, cache: "no-cache" }),
      loadStudyEditions(controller.signal),
      loadCuration(controller.signal),
    ]);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.books)) throw new Error("Invalid catalogue");
    allBooks = data.books.map(validateBook);
    applyCuration(allBooks, curation);
    contents = data.collectionContents || {};
    replacements = curation;
    studyEditions = editions;
    await getManagement();
    const removed=await management.visibility();
    setVisibleBooks(removed);
    model=createCatalogueModel(data, studyEditions);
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
    const kinds=['教材','讲义','题集','试卷','论文','课件','资料汇编','工具书','专著','指南'];
    $('kind').replaceChildren(new Option('全部类型',''),...kinds.filter(k=>books.some(b=>b.tags.includes(k))).map(k=>new Option(k,k)));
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
    restoreEntry();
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
  // The importer appends new records. Excluded and removed works are already filtered.
  const latest = books.at(-1);
  $("newArrival").hidden = !latest;
  if (latest) {
    $("newBookName").textContent = latest.title + " · " + latest.author;
    $("newArrival").title = "在书架查看《" + latest.title + "》";
  }
  $("totalSummary").textContent = books.length + " 份资料 · " + categories.size + " 个学科";
}

function validTag() {
  return !state.tag || books.some(model.filterFor({group:state.group, cat:state.cat, subcat:state.subcat, tag:state.tag}));
}

function readState() {
  const params = new URL(location.href).searchParams;
  state = allFilters();
  for (const key of Object.keys(state)) {
    if (params.has(key)) state[key] = params.get(key);
  }
  state = model.normalizeState(state);
  if (![...$("kind").options].some(option=>option.value===state.kind)) state.kind="";
  if (state.saved !== "1") state.saved = "";
  if (!editionLabels.has(state.edition)) state.edition = "all";
  if (!validTag()) state.tag = "";
  syncControls();
}

function syncControls() {
  $("search").value = state.q;
  for (const id of ["kind", "edition", "format", "sort"]) $(id).value = state[id];
}

function saveState(push = false) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(state)) {
    if (!value || value === allFilters()[key]) url.searchParams.delete(key);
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
    const count = books.filter(book => inCollection(book) && inCategory(book, cat)).length;
    const button = filterButton(name, cat, "category", !state.group && state.cat === cat, () => selectSubject("", cat));
    button.append(node("span", "category-count", String(count)));
    return button;
  };
  const hubs = [...model.groups.values()].map(group => {
    const count = books.filter(book => inCollection(book) && model.inGroup(book, group)).length;
    const button = filterButton("", group.id, "subject-hub", state.group === group.id,
      () => selectSubject(state.group === group.id ? "" : group.id, "all", group.id));
    button.dataset.group = group.id;
    button.dataset.current = String(state.group === group.id || group.ids.includes(state.cat));
    if (group.ids.includes(state.cat)) button.setAttribute("aria-current", "true");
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
    const count=books.filter(b=>inCollection(b)&&inCategory(b,state.cat)&&(!s.id||bookSubcategories(b).includes(s.id))).length;
    return filterButton(`${s.name} ${count}`,s.id,'tag-chip subcategory',state.subcat===s.id,()=>{
      state.subcat=s.id;state.tag='';renderSubcategories();renderTags();render();saveState(true);
    });
  }));
}

function renderTags() {
  const query = $("tagSearch").value.trim();
  const candidates = books.filter(book => inCollection(book) && matchesEdition(book));
  const allGroups = model.tagGroups(candidates, state);
  const groups = query ? model.tagGroups(candidates, state, query) : allGroups;
  const allCount = allGroups.reduce((n, g) => n + g.tags.length, 0);
  $("tagSummary").replaceChildren(node("span", "full-label", "按"), "标签", node("span", "full-label", "细分（" + allCount + "）"));
  $("selectedTag").textContent=state.tag||"机构、主题、用途";
  const select=tag=>{
    state.tag=tag;renderTags();render();saveState();
    [...$("tagFilter").querySelectorAll('button')].find(b=>b.dataset.value===tag)?.focus();
  };
  const sections = groups.map(group => {
    const section = node('section', 'facet-group');
    section.append(node('h3', '', group.name));
    const list = node('div', 'facet-options');
    const expanded = expandedFacets.has(group.name);
    const visible = query || expanded ? group.tags : group.tags.filter(({tag}, index) => index < 8 || tag === state.tag);
    for (const {tag, count} of visible) {
      const button = filterButton(tag, tag, 'tag-chip', state.tag === tag, () => select(tag));
      button.append(node('span', 'tag-count', String(count)));
      list.append(button);
    }
    section.append(list);
    if (!query && group.tags.length > 8) {
      const more = node('button', 'facet-more', expanded ? '收起' : '查看全部 ' + group.tags.length + ' 项');
      more.type = 'button';
      more.dataset.facet = group.name;
      more.setAttribute('aria-label', more.textContent + '（' + group.name + '）');
      more.setAttribute('aria-expanded', String(expanded));
      more.addEventListener('click', () => {
        if (expanded) expandedFacets.delete(group.name);
        else expandedFacets.add(group.name);
        renderTags();
        [...$('tagFilter').querySelectorAll('.facet-more')].find(b => b.dataset.facet === group.name)?.focus();
      });
      section.append(more);
    }
    return section;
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

function attachStudyEditions(originals, editions) {
  if (!editions.length) return;
  function show() {
    if (!originals.open) return;
    originals.removeEventListener('toggle', show);
    const panel = node('div', 'edition-browser');
    const sections = editions.map(studyEditionSection);
    if (editions.length >= 8) {
      const label = node('label', 'edition-query');
      const input = node('input');
      input.type = 'search';
      input.placeholder = '章节名、题解或范围';
      const count = node('p', 'edition-count', '共 ' + editions.length + ' 份学习版');
      count.setAttribute('role', 'status');
      label.append(node('span', '', '查找本书学习版'), input);
      const texts = editions.map(edition => (edition.title + ' ' + edition.scope).normalize('NFKC').toLowerCase());
      input.addEventListener('input', () => {
        const terms = input.value.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
        let matches = 0;
        sections.forEach((section, index) => {
          section.hidden = !terms.every(term => texts[index].includes(term));
          if (!section.hidden) matches++;
        });
        count.textContent = matches ? '显示 ' + matches + ' 份，共 ' + editions.length + ' 份学习版' : '没有找到对应学习版，试试章节名或更短的关键词。';
      });
      panel.append(label, count);
    }
    panel.append(...sections);
    originals.append(panel);
  }
  originals.addEventListener('toggle', show);
  show();
}

function editionAvailability(book) {
  const editions = (book.ownerAccess && studyEditions.get(book.id)) || [];
  return {
    retypeset: editions.some(edition => edition.links.pdf),
    answers: editions.some(edition => edition.links.answers),
  };
}

function matchesEdition(book) {
  if(state.kind && !book.tags.includes(state.kind))return false;
  return state.edition === "all" || editionAvailability(book)[state.edition];
}

const bindings = new Map([
  ["upload-737850270", "jade"], ["upload-743483749", "clay"],
  ["upload-735645128", "ink"], ["bd-lingjun-2025-combined", "indigo"],
  ["upload-735645291", "clay"], ["upload-735647630", "jade"],
  ["upload-735644213", "indigo"], ["upload-735648009", "ink"]
]);

function bookCard(book, expanded=false) {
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
  const editionStatus = node("p", "book-edition-status");
  const availability = editionAvailability(book);
  for (const [key, label] of editionLabels) {
    if (availability[key]) editionStatus.append(node("span", "", label));
  }
  const actions = node("div", "actions");
  const preview = node("button", "view", book.preview.kind === "title-card" ? "查看题名卡" : `试读 ${book.previewImages.length} 页`);
  preview.type = "button";
  preview.setAttribute("aria-label", `${preview.textContent}《${book.title}》`);
  preview.addEventListener("click", () => visit(book, "preview"));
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
    originals.append(links);
    attachStudyEditions(originals, editions);
    const locations = replacementLocations.get(book.id);
    if (locations?.length) {
      const list = node("ul", "replacement-locations");
      list.setAttribute("role", "list");
      list.setAttribute("aria-label", "收录位置");
      for (const { title, location, view } of locations) {
        const item = node("li", "", "《" + title + "》");
        item.append(node("span", "", location));
        if (view) item.append(ownerLink(view, "单独查看", "", title));
        list.append(item);
      }
      originals.append(list);
    }
    if (editions.length) actions.classList.add('has-study-editions');
    actions.append(originals);
  }
  if(management?.canManage && !expanded){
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
        if(expanded){location.href='shelf.html?tag='+encodeURIComponent(tag);return;}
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
  if(!expanded) {
    const link = node("a","book-link");
    link.href=bookLink(book);
    link.append(...title.childNodes);
    title.append(link);
    link.addEventListener('click',event=>{
      if(event.ctrlKey || event.shiftKey || event.metaKey || event.altKey)return;
      event.preventDefault();
      visit(book,'detail');
    });
  }
  heading.append(top, title, node("p", "author", book.author));
  if(!expanded)heading.append(node('p','synopsis',book.desc.split(/[。；]/)[0]));
  const guide=guides.find(item=>item.book===book.id);
  if(guide){
    const read=node('a','related-guide','导读 · '+guide.title);
    read.href='notes.html?topic='+guide.slug;
    heading.append(read);
  }
  if(expanded){
    details.open=true;
    const parts=Object.hasOwn(contents,book.id)&&contents[book.id];
    if(parts?.length){
      const list=node('details','parts'), rows=node('ol');
      list.append(node('summary','', '分册与页码（'+parts.length+'）'),rows);
      for(const item of parts){
        const row=node('li');
        row.append(node('span','',item.title),node('b','',item.start+'–'+item.end+' 页'));
        rows.append(row);
      }
      list.open=parts.length<=6;
      list.addEventListener('toggle',()=>{if(list.open && parts.length>6)list.scrollIntoView({block:'start'});});
      details.append(list);
    }
    const share=node('button','share-link','复制书目链接');
    share.type='button';
    share.addEventListener('click',async()=>{
      try {await navigator.clipboard.writeText(bookLink(book));share.textContent='链接已复制';}
      catch {const copy=node('input');copy.readOnly=true;copy.value=bookLink(book);copy.setAttribute('aria-label','长按复制书目链接');share.replaceWith(copy);copy.select();}
    });
    heading.append(share,node('p','shelf-id','书目 ID　'+book.id));
  }
  const branches=bookSubcategories(book).map(id=>subcategories.find(s=>s.id===id)?.name).filter(Boolean);
  if(branches.length)heading.append(node('p','book-branches',branches.join(' / ')));
  const jacket = node("button", "cover-button");
  const cover = node("img", "book-cover");
  cover.alt = "";
  cover.loading = "lazy";
  cover.decoding = "async";
  cover.width = 72;
  cover.height = 96;
  cover.addEventListener("error", () => {
    cover.remove();
    if (!jacket.dataset.binding) jacket.append(node("span", "cover-fallback", book.format.toUpperCase()));
  }, {once: true});
  cover.src = book.previewImages[0];
  const identity = node("div", "book-identity");
  jacket.type = "button";
  jacket.setAttribute("aria-label", "打开《" + book.title + "》试读");
  jacket.addEventListener("click", () => visit(book, "preview"));
  jacket.append(cover);
  // Typeset jackets for plain course title sheets. The reader always shows the actual scan.
  const binding = bindings.get(book.id);
  if (binding) {
    jacket.dataset.binding = binding;
    const shortTitle = book.title.split("（")[0];
    const titleLines = shortTitle.startsWith("高中数学") ? ["高中数学", shortTitle.slice(4)] : [shortTitle];
    const lettering = node("span", "binding-title");
    lettering.append(...titleLines.map(line => node("span", "", line)));
    jacket.append(lettering);
  }
  identity.append(heading, jacket);
  if(!expanded) card.append(bookmark(book));
  card.append(identity, meta);
  if (editionStatus.childElementCount) card.append(editionStatus);
  card.append(details, access, actions);

  return card;
}

function bookGrid(orderedBooks) {
  const grid = node("div", "books");
  grid.append(...orderedBooks.map(book => {
    if (!currentCards.has(book)) currentCards.set(book, bookCard(book));
    return currentCards.get(book);
  }));
  return grid;
}

function bookGroups(filtered, limit) {
  if (!filtered.length) return [];
  if (state.sort !== "default" || state.q.trim() || state.tag || state.subcat) return [bookGrid(filtered.slice(0, limit))];

  const group = model.groups.get(state.group);
  const scopedCategories = group?.ids || [...categories.keys()];
  const subdivisions = state.cat === "all" ? [] : subcategories.filter(item => item.parent === state.cat);
  if (state.cat !== "all" && !subdivisions.length) return [bookGrid(filtered.slice(0, limit))];

  const names = state.cat === "all"
    ? new Map(scopedCategories.map(id => [id, categories.get(id)]))
    : new Map(subdivisions.map(({ id, name }) => [id, name]));
  const grouped = new Map([...names.keys()].map(id => [id, []]));
  const unclassified = [];
  for (const book of filtered) {
    // A cross-listed work appears once in this view, under its first matching classification.
    const memberships = state.cat === "all" ? bookCategories(book) : bookSubcategories(book);
    const key = memberships.find(id => grouped.has(id));
    (grouped.get(key) || unclassified).push(book);
  }
  if (unclassified.length) {
    grouped.set("general", unclassified);
    names.set("general", "其他资料");
  }
  const populated = [...grouped].filter(([, items]) => items.length);
  if (populated.length < 2) return [bookGrid(filtered.slice(0, limit))];
  const sections = [];
  let remaining = limit;
  for (const [key, items] of populated) {
    if (!remaining) break;
    const visible = items.slice(0, remaining);
    remaining -= visible.length;
    const section = node("div", "result-section");
    const header = node("div", "result-section-heading");
    const label = node("p", "", names.get(key));
    label.id = "result-section-" + key;
    section.setAttribute("role", "group");
    section.setAttribute("aria-labelledby", label.id);
    header.append(label, node("span", "", items.length + " 份"));
    section.append(header, bookGrid(visible));
    sections.push(section);
  }
  return sections;
}

function render() {
  if (!loaded) return;
  const candidates = books.filter(book => inCollection(book) && matchesEdition(book));
  const filtered = candidates.filter(model.filterFor(state, {candidates}));
  const filterKey = JSON.stringify(state);
  if (lastFilters !== filterKey) resultLimit = pageSize;
  lastFilters = filterKey;
  if (state.sort === "default" || state.sort === "title") {
    const byTitle = (a, b) => titleOrder.compare(a.title, b.title);
    if (state.sort === "default" && state.q.trim()) {
      const relevance = model.relevanceFor(state.q);
      const scores = new Map(filtered.map(book => [book, relevance(book)]));
      filtered.sort((a,b) => scores.get(b) - scores.get(a) || byTitle(a,b));
    } else filtered.sort(byTitle);
  }
  if (state.sort === "recent") filtered.reverse();
  if (state.sort === "year") filtered.sort((a, b) => (b.year || 0) - (a.year || 0));
  if (state.sort === "size") filtered.sort((a, b) => sizeBytes(a) - sizeBytes(b));
  $("books").replaceChildren(...bookGroups(filtered, resultLimit));
  $("moreBooksPanel").hidden = resultLimit >= filtered.length;
  $("pageSummary").textContent = `已显示 ${Math.min(filtered.length, resultLimit)} 份，共 ${filtered.length} 份`;
  $("moreBooks").textContent = `再显示 ${Math.min(pageSize, Math.max(0, filtered.length - resultLimit))} 份`;
  $("emptyState").hidden = filtered.length !== 0;
  const emptyCategory = state.cat !== "all" && !books.some(book => inCategory(book,state.cat));
  const emptySubcategory=state.subcat&&!books.some(b=>inCategory(b,state.cat)&&bookSubcategories(b).includes(state.subcat));
  $("emptyStateTitle").textContent = emptySubcategory ? `${subcategories.find(s=>s.id===state.subcat)?.name}暂未添加书籍` : emptyCategory ? `${categories.get(state.cat)}暂未添加书籍` : "还没有找到匹配的资料";
  $("emptyStateHint").textContent = emptyCategory ? "分类已建立，添加对应书籍后会显示在这里。" : "试试更短的关键词，或清除部分筛选。";
  updateSavedCount();
  if (state.saved && !$("favoriteCount").textContent) {
    $("emptyStateTitle").textContent = "这个浏览器还没有收藏";
    $("emptyStateHint").textContent = "点书名旁的书签即可收藏。收藏只保存在当前浏览器。";
  }
  $("stats").textContent = filtered.length === books.length ? "共 " + books.length + " 份" : filtered.length + " 份结果，共 " + books.length + " 份资料";
  const categoryName = model.groups.get(state.group)?.name || categories.get(state.cat) || '全部资料';
  $("currentCategory").textContent=categoryName;
  const uploadLink = new URL("upload.html", location.href);
  if (state.cat !== "all") uploadLink.searchParams.set("cat", state.cat);
  if (state.subcat) uploadLink.searchParams.set("subcat", state.subcat);
  document.querySelector(".owner-entry").href = uploadLink.href;
  $("resultsTitle").textContent=state.subcat?categoryName+" / "+subcategories.find(s=>s.id===state.subcat).name:categoryName;
  if (state.saved) $("resultsTitle").textContent = "我的收藏";
  else if (state.q) $("resultsTitle").textContent = "搜索结果";
  else if (state.sort === "recent" && state.cat === "all" && !state.group) $("resultsTitle").textContent = "最近入库";
  const active=[];
  const add=(label,key)=>active.push(filterButton(label+" ×",key,'active-filter',false,()=>{
    state[key]=allFilters()[key];
    if(key==='cat'){state.subcat='';state.tag='';}if(key==='subcat')state.tag='';
    syncControls();
    renderCategories();renderSubcategories();renderTags();render();saveState();focusResults();
  }));
  if (state.saved) add("本机收藏", "saved");
  if (state.sort !== "default") add($("sort").selectedOptions[0].textContent, "sort");
  if (state.group) add(model.groups.get(state.group).name, 'group');
  if (state.cat !== 'all') add(categories.get(state.cat), 'cat');
  if (state.subcat) add(subcategories.find(s => s.id === state.subcat).name, 'subcat');
  if(state.q)add("搜索："+state.q,'q');
  if(state.tag)add(state.tag,'tag');
  if(state.kind)add(state.kind,"kind");
  if (state.edition !== 'all') add(editionLabels.get(state.edition), 'edition');
  if(state.format!=='all')add(state.format.toUpperCase(),'format');
  const restricted = Boolean(state.group || state.cat!=='all' || state.tag || state.kind || state.saved || state.format!=='all' || state.edition!=='all');
  $("globalSearch").hidden=!restricted;
  $("globalSearch").textContent=state.q?'保留关键词，搜全库':'切换到全库搜索';
  $("emptyGlobal").hidden=!restricted||!state.q;
  if(!filtered.length && active.length && !emptyCategory) {
    $("emptyStateHint").textContent='当前条件包含 '+active.map(btn=>btn.textContent.slice(0,-2)).join('、')+'。可以减少筛选条件或重置。';
  }
  $("activeFilters").replaceChildren(...active);$("activeFilters").hidden=!active.length;
}

function openShelf(filters) {
  if (!loaded) return;
  state = {...allFilters(), ...filters};
  $("tagDetails").open = false;
  $("tagSearch").value = "";
  syncControls();
  syncSubjectPanel();
  renderCategories();
  renderSubcategories();
  renderTags();
  render();
  saveState(true);
  focusResults();
}
$("favorites").addEventListener("click", () => openShelf({saved:state.saved ? "" : "1"}));
$("newArrival").addEventListener("click", () => {
  const latest = books.at(-1);
  if (latest) openShelf({q:latest.title});
});

$("moreBooks").addEventListener("click", () => {
  const previousCount = $("books").querySelectorAll(".book").length;
  resultLimit += pageSize;
  render();
  const firstNew = $("books").querySelectorAll(".book h3")[previousCount];
  if (firstNew) {
    firstNew.tabIndex = -1;
    firstNew.focus({preventScroll:true});
    firstNew.scrollIntoView({block:"start"});
  }
});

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
    picture.addEventListener("error", () => {
      picture.hidden = true;
      const retry=node("button","primary","第 "+(index+1)+" 页未加载，点此重试");
      retry.type="button";
      retry.addEventListener("click",()=>{retry.remove();picture.hidden=false;picture.src=url;});
      figure.append(retry);
    });
    figure.append(picture, node("figcaption", "", titleCard ? "书目题名卡" : `第 ${index + 1} 页 · 试读`));
    return figure;
  }));
  $("previewModal").showModal();
  $("previewPages").scrollTop = 0;
  $("previewClose").focus();
}

function bookLink(book) {
  const url=new URL('shelf.html',location.href);
  url.searchParams.set('book',book.id);
  return url.href;
}

// Keep transient list state in the history entry, never in the shared link.
function visit(book,view) {
  const url=new URL(location.href);
  url.searchParams.set('book',book.id);
  url.searchParams.set('view',view);
  const entry={...history.state,limit:resultLimit,top:scrollY};
  history.replaceState(entry,'');
  history.pushState({...entry,fromShelf:true},'',url);
  showBook(book,view);
}
function showBook(book,view) {
  if(view==='preview'){previewBook(book);return;}
  $('detailContent').replaceChildren(bookCard(book,true));
  $('detail').showModal();
  $('detailContent').scrollTop=0;
  $('detailClose').focus({preventScroll:true});
}
function restoreEntry() {
  const url=new URL(location.href);
  const id=url.searchParams.get('book');
  const replacement=Object.hasOwn(replacements,id)?replacements[id].replacement:null;
  const book=books.find(item=>item.id===(replacement||id));
  if(!$('previewModal').open && !$('detail').open && history.state?.limit>resultLimit){
    resultLimit=Math.min(books.length,history.state.limit);
    render();
  }
  const view=url.searchParams.get('view');
  if($('previewModal').open)$('previewModal').close();
  if($('detail').open && (!book || document.querySelector('#detailContent .book')?.dataset.id!==book.id))$('detail').close();
  if(book && (view==='preview'||!$('detail').open))showBook(book,view);
  if(id && !book){
    $('collectionNotice').hidden=false;
    $('collectionNotice').textContent='书目已移出或链接无效，请重新搜索。';
  }
  if(history.state?.top!==undefined)scrollTo({top:history.state.top,behavior:'instant'});
  else if(location.hash){
    const anchor=document.getElementById(location.hash.slice(1));
    if(anchor)anchor.scrollIntoView();
  }
}
function closeBook() {
  if(history.state?.fromShelf){history.back();return;}
  const url=new URL(location.href);
  if(url.searchParams.get('view')!=='preview')url.searchParams.delete('book');
  url.searchParams.delete('view');
  history.replaceState(null,'',url);
  restoreEntry();
}
for(const id of ['detail','previewModal']){
  const dialog=$(id);
  dialog.addEventListener('cancel',event=>{event.preventDefault();closeBook();});
  dialog.addEventListener('click',event=>{
    if(event.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeBook();
  });
}
$('detailClose').addEventListener('click',closeBook);
$('previewClose').addEventListener('click',closeBook);
$('previewModal').addEventListener('close',()=>{if(!$('previewModal').open)$('previewPages').replaceChildren();});
$('detail').addEventListener('close',()=>{if(!$('detail').open)$('detailContent').replaceChildren();});
for(const id of ['globalSearch','emptyGlobal'])$(id).addEventListener('click',()=>{
  openShelf({q:state.q});
  if(!state.q)$('search').focus();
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
for (const id of ["kind", "edition", "format", "sort"]) $(id).addEventListener("change", event => { state[id] = event.target.value; renderTags();render(); saveState(); });
$("tagSearch").addEventListener("input",renderTags);
function resetFilters() {
  $("tagSearch").value="";
  state = allFilters();
  resultLimit = pageSize;
  expandedFacets.clear();
  syncControls();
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
window.addEventListener("popstate", () => {
  if(!loaded)return;
  readState();
  if(lastFilters!==JSON.stringify(state)){
    syncSubjectPanel();renderCategories();renderSubcategories();renderTags();render();
  }
  restoreEntry();
});
loadBooks();
