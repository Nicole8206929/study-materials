// The catalogue supplies the subject tree, tag aliases and the original filenames.
const fold = value => String(value).normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
  .replace(/\.(?:pdf|epub|pptx?)(?=\s|$)/gu, '').replace(/[_./\\,，:：·・()（）【】\[\]–—-]+/gu, ' ')
  .replace(/\s+/gu, ' ').trim();

function searchIndex(fields) {
  const names = fields.filter(Boolean).map(fold);
  return {text: names.join('\n'), compact: names.map(name => name.replaceAll(' ', '')).join('\n')};
}

const hasTerm = (index, term) => index.text.includes(term) || index.compact.includes(term.replaceAll(' ', ''));

// Keep the extension and folder boundaries for exact filename lookup. A local
// copy may have a different folder or use hyphens instead of spaces.
function filename(value, defaultFormat = '') {
  const parts = value.trim().normalize('NFKC').replaceAll('\\', '/').split('/');
  let basename = parts.pop();
  const suffix = /\.(pdf|epub|pptx?)$/iu.exec(basename);
  if (!suffix && !defaultFormat) return null;
  if (suffix) basename = basename.slice(0, -suffix[0].length);
  const stem = fold(basename).replaceAll(' ', '');
  if (!stem) return null;
  const name = stem + '.' + (suffix ? suffix[1] : defaultFormat).toLowerCase();
  return {name, path:[...parts.map(fold).map(p => p.replaceAll(' ', '')), name].join('/'), hasFolder:parts.length > 0};
}

export function createCatalogueModel(data, studyEditions = new Map()) {
  const categories = new Map(data.categories.map(c => [c.id, c.name]));
  const categoryTerms = new Map(data.categories.map(c => [c.id, [c.name, ...(c.searchNames || [])]]));
  const groups = new Map((data.categoryGroups || []).filter(g => g.id).map(g => [g.id, g]));
  const subcategories = data.subcategories || [];
  const branchNames = new Map(subcategories.map(s => [s.id, s.name]));
  const aliases = data.categoryAliases || {}, children = data.subcategoryAliases || {}, tagAliases = data.tagAliases || {};
  const canonicalTag = t => Object.hasOwn(tagAliases, t) ? tagAliases[t] : t;
  const tagNames = new Map();
  for (const [alias, tag] of Object.entries(tagAliases)) {
    if (!tagNames.has(tag)) tagNames.set(tag, [tag]);
    tagNames.get(tag).push(alias);
  }
  const aliasTerms = new Map();
  for (const names of tagNames.values()) {
    const alternatives = names.map(fold);
    for (const name of alternatives) aliasTerms.set(name, alternatives);
  }
  const namesOfTag = tag => tagNames.get(tag) || [tag];
  const tagsOf = b => [...new Set(b.tags.map(canonicalTag))];
  const catsOf = b => b.cats || [b.cat], subsOf = b => b.subcats || (b.subcat ? [b.subcat] : []);
  const inGroup = (b, group) => catsOf(b).some(cat => group.ids.includes(cat));
  const records = new WeakMap();
  function indexOf(book) {
    if (!records.has(book)) {
      const subjects = [...catsOf(book).flatMap(cat => categoryTerms.get(cat) || []),
        ...subsOf(book).map(id => branchNames.get(id)), ...[...groups.values()].filter(g => inGroup(book,g)).map(g => g.name)];
      const primaryBranch = subsOf(book).find(id => subcategories.some(branch => branch.id === id && branch.parent === book.cat));
      const primary = [...(categoryTerms.get(book.cat) || []), branchNames.get(primaryBranch),
        ...[...groups.values()].filter(group => group.ids.includes(book.cat)).map(group => group.name)];
      const filenames = (book.searchTitles || []).map(fold);
      const editionNames = (studyEditions.get(book.id) || []).map(edition => edition.title);
      const tags = tagsOf(book).flatMap(namesOfTag);
      const title = fold(book.title), author = fold(book.author);
      records.set(book, {
        all: searchIndex([title, author, ...filenames, ...tags, ...subjects, ...editionNames]),
        title, author, filenames, primary:searchIndex(primary), subjects:searchIndex(subjects), tags:searchIndex(tags),
        editions:searchIndex(editionNames)
      });
    }
    return records.get(book);
  }

  // Keep secondary mentions searchable, while putting the named book or subject first.
  function relevanceFor(query) {
    const phrase = fold(query);
    return book => {
      const record = indexOf(book);
      if (record.title === phrase) return 10;
      if (record.author === phrase) return 9.5;
      if (record.title.includes(phrase)) return 9;
      if (record.author.includes(phrase)) return 8;
      if (record.filenames.includes(phrase)) return 7;
      if (hasTerm(record.primary, phrase)) return 6;
      if (hasTerm(record.subjects, phrase)) return 5;
      if (hasTerm(record.tags, phrase)) return 4;
      if (hasTerm(record.editions, phrase)) return 3;
      return 0;
    };
  }

  const normalizeState = input => {
    const s = {q:'', group:'', cat:'all', subcat:'', tag:'', format:'all', sort:'default', ...input};
    if (Object.hasOwn(aliases, s.cat)) Object.assign(s, aliases[s.cat]);
    if (Object.hasOwn(children, s.subcat)) Object.assign(s, children[s.subcat]);
    if (!categories.has(s.cat)) s.cat = 'all';
    if (s.cat !== 'all' || !groups.has(s.group)) s.group = '';
    if (!subcategories.some(c => c.id === s.subcat && c.parent === s.cat)) s.subcat = '';
    s.tag = canonicalTag(s.tag);
    if (!['all','pdf','epub'].includes(s.format)) s.format = 'all';
    if (!['default','title','year','size','recent'].includes(s.sort)) s.sort = 'default';
    return s;
  };

  const filenames = new WeakMap();
  function namesOf(book) {
    if (!filenames.has(book)) {
      const names = new Set(), paths = new Set();
      for (const field of [book.title, ...(book.searchTitles || [])]) {
        const source = filename(field, book.format);
        if (source) {
          names.add(source.name);
          if (source.hasFolder) paths.add(source.path);
        }
      }
      filenames.set(book, {names, paths});
    }
    return filenames.get(book);
  }

  function queryFor(input, ignoreTag) {
    const s = normalizeState(input);
    const group = groups.get(s.group);
    const terms = s.q.trim().split(/\s+/u).map(fold).filter(Boolean).map(term => aliasTerms.get(term) || [term]);
    const requested = filename(s.q);
    const inScope = book => {
      if (group && !inGroup(book, group)) return false;
      if (s.cat !== 'all' && !catsOf(book).includes(s.cat)) return false;
      if (s.subcat && !subsOf(book).includes(s.subcat)) return false;
      if (!ignoreTag && s.tag && !tagsOf(book).includes(s.tag)) return false;
      return s.format === 'all' || book.format.toLowerCase() === s.format;
    };
    const fuzzy = book => terms.every(choices => choices.some(term => hasTerm(indexOf(book).all, term)));
    // 2 = complete path, 1 = complete basename, 0 = ordinary keyword match.
    const tier = book => {
      if (requested) {
        const {names, paths} = namesOf(book);
        if (requested.hasFolder && paths.has(requested.path)) return 2;
        if (names.has(requested.name)) return 1;
      }
      return fuzzy(book) ? 0 : -1;
    };
    return {requested, inScope, tier};
  }

  function filterFor(input, {ignoreTag = false, candidates = data.books || []} = {}) {
    const {requested, inScope, tier} = queryFor(input, ignoreTag);
    let best = 0;
    if (requested) {
      for (const book of candidates) {
        if (inScope(book)) best = Math.max(best, tier(book));
      }
    }
    return book => inScope(book) && tier(book) === best;
  }

  const redundant = new Set([...categories.values(), ...branchNames.values(), '数学竞赛','物理','英语','生物','高中','管理学']);
  const fixedGroups = (data.tagGroups || []).map(g => ({name:g.name, tags:[...new Set(g.tags.map(canonicalTag))]}));
  const assigned = new Set(fixedGroups.flatMap(g => g.tags));
  function tagGroups(books, state, query = '') {
    const {inScope, tier} = queryFor(state, true);
    const counts = new Map(), best = new Map();
    for (const book of books) {
      if (!inScope(book)) continue;
      const match = tier(book);
      if (match < 0) continue;
      // Selecting a tag changes the scope in which an exact filename takes precedence.
      for (const tag of tagsOf(book)) {
        const previous = best.get(tag) ?? -1;
        if (match > previous) {
          best.set(tag, match);
          counts.set(tag, 1);
        } else if (match === previous) {
          counts.set(tag, counts.get(tag) + 1);
        }
      }
    }
    const sections = [...fixedGroups];
    sections.splice(1, 0, {name:'知识主题', tags:[...counts.keys()].filter(t => !assigned.has(t))});
    const terms = fold(query).split(' ').filter(Boolean);
    return sections.map(g => ({
      name: g.name,
      tags: g.tags.filter(t => counts.has(t) && (!redundant.has(t) || state.tag === t)
          && (!terms.length || terms.every(term => hasTerm(searchIndex(namesOfTag(t)), term))))
        .map(tag => ({tag, count:counts.get(tag)}))
        .sort((a,b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'))
    })).filter(g => g.tags.length);
  }
  return {categories, groups, subcategories, normalizeState, filterFor, relevanceFor, matches:(b, s, options) => filterFor(s, options)(b), tagGroups, tagsOf, inGroup};
}
