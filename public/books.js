export const states = ['Unchecked', 'On Libby', 'On Spotify', 'On both', 'On hold', 'No match']
export const maxBooks = 30000
export const maxBytes = 32 * 1024 * 1024

export function clean(value) {
  return String(value ?? '').toWellFormed().replace(/[\s\u0000-\u001f]+/g, ' ').trim().slice(0, 600).toWellFormed()
}

export function normalize(value) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{Mark}/gu, '')
    .replace(/&/g, 'and').replace(/[^\p{Letter}\p{Number}]/gu, '')
}

// Keep the original title on screen. Numbered series and edition notes add
// noise to retailer searches and are often absent from audio editions.
export function searchTitle(title) {
  return title.replace(/\s*[(\[][^()[\]]*(?:#\s*[\d.]+|edition|audiobook|unabridged)[^()[\]]*[)\]]\s*$/i, '').trim() || title
}

function titleKey(title) {
  return normalize(searchTitle(title).replace(/^(?:the|an|a)\s+/i, '')
    .replace(/\s*\((?:version\s*[\d.]+[^)]*|\d{4}|dramatic reading|solo)\)\s*$/i, '')
    .replace(/[,;]\s*or[,\s].*$/i, ''))
}

function authorKey(name) {
  const words = name.replace(/^(?:Sir|Dr|Dame|Lord|Prof)\.?\s+/i, '').replace(/\s*,?\s+(?:Jr\.?|Sr\.?|III)$/i, '').split(/[\s.]+/).filter(Boolean)
  return (words.length > 1 ? normalize(words[0]).slice(0, 1) : '') + '/' + normalize(words.at(-1) || '')
}

function matchKey(title, author) {
  const key = titleKey(title)
  const name = authorKey(author)
  return key && name.length >= 3 ? key + '/' + name : null
}

export function makeIndex(recordings) {
  const index = new Map()
  for (const recording of recordings) {
    const [title, author, path, seconds] = recording
    if (!/^[\w%-]+$/.test(path) || seconds <= 0) continue
    const key = matchKey(title, author)
    if (!key) continue
    const previous = index.get(key)
    // Prefer the earliest plain title over versions annotated with extras.
    if (!previous || previous[0].length > title.length) index.set(key, recording)
  }
  return index
}

export function matchBook(index, book) {
  return index.get(matchKey(book.title, book.author))
}

export function searchUrl(book, library) {
  const q = encodeURIComponent([searchTitle(book.title), book.author].filter(Boolean).join(' '))
  if (library === undefined) return 'https://open.spotify.com/search/' + q + '/audiobooks'
  if (!validCode(library)) throw new Error('Invalid library')
  return 'https://' + library + '.overdrive.com/search?mediaTypes=audiobook&query=' + q
}

export function validCode(code) {
  return typeof code === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(code)
}

export function libraryCode(input) {
  try {
    const url = new URL(input.includes('://') ? input : 'https://' + input)
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
    const code = url.hostname === 'libbyapp.com'
      ? url.pathname.match(/^\/library\/([^/]+)(?:\/|$)/)?.[1]
      : url.hostname.match(/^([^.]+)\.overdrive\.com$/)?.[1]
    if (validCode(code) && !['www','help','company','developer'].includes(code)) return code
  } catch {
    return
  }
}

function *csvRows(text) {
  let row = [], field = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') field += ch
      else if (text[i + 1] === '"') { field += '"'; i++ }
      else quoted = false
    } else if (ch === '"' && field === '') quoted = true
    else if (ch === ',') { row.push(field); field = '' }
    else if (ch === '\r' || ch === '\n') {
      row.push(field)
      yield row
      row = []
      field = ''
      if (ch === '\r' && text[i + 1] === '\n') i++
    } else field += ch
    if (row.length > 500) throw new Error('Too many columns. Choose a Goodreads CSV export.')
  }
  if (quoted) throw new Error('This CSV ends inside a quoted field. Try a fresh export from Goodreads.')
  if (row.length || field) yield [...row, field]
}

export function bookKey(book) {
  return JSON.stringify([book.title.toLowerCase(), book.author.toLowerCase(), book.shelf])
}

export function combine(...shelves) {
  const result = new Map()
  for (const shelf of shelves) for (const book of shelf) {
    const key = bookKey(book)
    if (book.title && !result.has(key)) result.set(key, book)
    if (result.size > maxBooks) throw new Error('Please use a smaller list. You can have up to 30,000 books.')
  }
  return [...result.values()]
}

export function readGoodreads(text) {
  const rows = csvRows(text.replace(/^\uFEFF/, ''))
  const header = rows.next().value?.map(s => s.trim().toLowerCase()) ?? []
  const [ti, au, sh] = ['title', 'author', 'exclusive shelf'].map(key => header.indexOf(key))
  if ([ti, au, sh].includes(-1)) throw new Error('Choose a Goodreads CSV with Title, Author and Exclusive Shelf columns.')
  const books = []
  for (const row of rows) {
    const shelf = clean(row[sh]).toLowerCase()
    if (shelf !== 'read' && shelf !== 'to-read') continue
    const title = clean(row[ti])
    if (title) books.push({title, author: clean(row[au]), shelf, state: 0})
    if (books.length > maxBooks) throw new Error('Please choose an export with at most 30,000 books.')
  }
  if (!books.length) throw new Error('No books found on Want to Read or Read. You can paste titles instead.')
  return combine(books)
}

export function readTitles(text) {
  const books = text.split(/\r?\n/).map(line => {
    const parts = line.trim().split(/\t+|\s+by\s+|\s+[—–]\s+/i)
    const author = parts.length > 1 ? clean(parts.pop()) : ''
    return {title: clean(parts.join(' by ')), author, shelf: 'to-read', state: 0}
  })
  const unique = combine(books)
  if (!unique.length) throw new Error('Enter at least one title.')
  return unique
}
