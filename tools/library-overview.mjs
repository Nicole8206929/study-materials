const $ = id => document.getElementById(id);
export const KEY = "nicole-library-reading-v1";
export const normalized = val => String(val ?? "").normalize("NFKC").toLocaleLowerCase();
export function summarize(books, editions, categories) {
  const active = new Set(books.map(book => book.id));
  const counts = new Map(categories.map(cat => [cat.id, 0]));
  let bytes = 0, missing = 0, previews = 0;
  for (const book of books) {
    if (Number.isSafeInteger(book.bytes) && book.bytes >= 0) bytes += book.bytes;
    else missing++;
    previews += Array.isArray(book.preview?.images) ? book.preview.images.length : 0;
    for (const category of new Set(book.cats?.length ? book.cats : [book.cat])) {
      if (counts.has(category)) counts.set(category, counts.get(category) + 1);
    }
  }
  return {books: books.length, bytes, missing, previews,
    editions: Object.entries(editions).filter(([id, list]) => active.has(id) && Array.isArray(list) && list.length).length,
    categories: categories.map(cat => ({...cat, count: counts.get(cat.id)})).sort((a,b) => b.count-a.count)};
}
export function formatBytes(bytes) {
  if (bytes >= 2**30) return (bytes / 2**30).toFixed(2) + " GiB";
  return (bytes / 2**20).toFixed(1) + " MiB";
}
export function parseProgress(raw) {
  try {
    const value = JSON.parse(raw ?? "{}");
    if (!value || Array.isArray(value) || typeof value !== "object") return {};
    return Object.fromEntries(Object.entries(value).filter(([id,v]) =>
      /^[a-zA-Z0-9_-]+$/.test(id) && v && Number.isSafeInteger(v.page) && v.page >= 0 &&
      Number.isSafeInteger(v.updated) && v.updated >= 0));
  } catch { return {}; }
}
const el = (tag, text = "") => Object.assign(document.createElement(tag), {textContent: text});
let books = [], byId = new Map(), reading = {};
let persistence = true;
function getReading(){
  try { return parseProgress(localStorage.getItem(KEY)); }
  catch { persistence = false; return {}; }
}
function writeReading(next) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); reading=next; return true; }
  catch { persistence=false; return false; }
}
function pageMax(book) {return Number.isSafeInteger(book?.pages) && book.pages > 0 ? book.pages : null;}
function pickBook(){
  const book=byId.get($("bookChoice").value);
  const max=pageMax(book);
  $("pageLimit").textContent = max ? "/ "+max+" 页" : "页（总页数未登记）";
  if (max) $("page").max = String(max); else $("page").removeAttribute("max");
  $("page").value=reading[book?.id]?.page ?? 0;
  $("save").disabled=!book||!persistence;
}
function filterChoices(){
  const query=normalized($("bookQuery").value).trim().split(/\s+/).filter(Boolean);
  const previous=$("bookChoice").value;
  const list=books.filter(b=>b.format==="PDF"&&query.every(t=>normalized([b.title,b.author,...(b.searchTitles??[])].join(" ")).includes(t)));
  $("bookChoice").replaceChildren(new Option(list.length?"请选择":"没有匹配的 PDF",""));
  for(const b of list) $("bookChoice").add(new Option(b.title+" — "+(b.author??""),b.id));
  if(list.some(b=>b.id===previous)) $("bookChoice").value=previous;
  else if(list.length===1) $("bookChoice").value=list[0].id;
  pickBook();
}
function renderReading(){
  const target=$("records");target.replaceChildren();
  const entries=Object.entries(reading).filter(([id])=>byId.has(id)).sort((a,b)=>b[1].updated-a[1].updated);
  if(!entries.length){const item=el("li","暂无阅读记录。");item.className="empty";target.append(item);return;}
  for(const [id,entry] of entries){
    const book=byId.get(id),li=el("li"),link=el("a",book.title);
    link.href="shelf.html?book="+encodeURIComponent(book.id);
    const max=pageMax(book);
    const detail=el("small","已读至第 "+entry.page+" 页"+(max?" / "+max+" 页":""));
    const remove=el("button","移除");remove.type="button";remove.setAttribute("aria-label","移除《"+book.title+"》阅读记录");
    remove.addEventListener("click",()=>{const next={...reading};delete next[id];if(writeReading(next)){renderReading();pickBook();$("saveStatus").textContent="已移除。";}else{$("saveStatus").textContent="浏览器存储不可用，未移除。";}});
    li.append(link,detail,remove);target.append(li);
  }
}
function renderCategories(stats){
  $("categories").replaceChildren();
  const max=Math.max(1,...stats.categories.map(c=>c.count));
  for(const c of stats.categories){
    const item=el("li"),link=el("a",c.name),count=el("span",String(c.count)),bar=el("progress");
    link.href="shelf.html?cat="+encodeURIComponent(c.id);count.className="number";
    bar.max=max;bar.value=c.count;bar.setAttribute("aria-label",c.name+" "+c.count+" 份");
    item.append(link,count,bar);$("categories").append(item);
  }
}
async function data(file){const r=await fetch(file);if(!r.ok)throw Error("load");return r.json();}
async function init(){
  $("retry").hidden=true;$("loadState").hidden=false;$("loadState").textContent="正在读取书目…";$("content").hidden=true;
  try{
    const [catalog,editions,curation]=await Promise.all([data("books.json"),data("study-editions.json"),data("shelf-curation.json")]);
    const excluded=new Set(Object.keys(curation.excluded??{}));
    if(!Array.isArray(catalog.books)||!Array.isArray(catalog.categories))throw Error("invalid catalogue");
    books=catalog.books.filter(b=>!excluded.has(b.id));byId=new Map(books.map(b=>[b.id,b]));
    const stats=summarize(books,editions.books??{},catalog.categories);
    $("bookCount").textContent=stats.books;$("bookBytes").textContent=formatBytes(stats.bytes)+(stats.missing?"*":"");$("previewCount").textContent=stats.previews;$("editionCount").textContent=stats.editions;
    if(stats.missing)$("bookBytes").title=stats.missing+" 份未登记大小";
    renderCategories(stats);reading=getReading();filterChoices();renderReading();
    $("saveStatus").textContent=persistence?"":"浏览器存储不可用，无法保存记录。";
    $("content").hidden=false;$("loadState").hidden=true;
  }catch{$("loadState").textContent="书目暂时无法读取，请检查网络后重试。";$("retry").hidden=false;}
}
if(typeof document!=="undefined"){
  $("bookQuery").addEventListener("input",filterChoices);
  $("bookChoice").addEventListener("change",pickBook);
  $("progressForm").addEventListener("submit",event=>{
    event.preventDefault();const id=$("bookChoice").value,book=byId.get(id),page=Number($("page").value),max=pageMax(book);
    if(!book||$("page").value===""||!Number.isSafeInteger(page)||page<0||(max!==null&&page>max)){$("saveStatus").textContent="请输入有效的 PDF 页码。";return;}
    const next={...reading,[id]:{page,updated:Date.now()}};
    if(writeReading(next)){renderReading();$("saveStatus").textContent="已保存在本浏览器。";}
    else{$("saveStatus").textContent="浏览器存储不可用，未保存。";$("save").disabled=true;}
  });
  $("retry").addEventListener("click",init);
  init();
}
