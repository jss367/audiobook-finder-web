import {clean, combine, libraryCode, makeIndex, matchBook, maxBooks, maxBytes, normalize,
  readGoodreads, readTitles, searchUrl, states, validCode} from './books.js'
import {libraries} from './libraries.js'

const $ = id => document.getElementById(id)
const all = selector => [...document.querySelectorAll(selector)]
const key = 'audiobook-finder:v1'
const pageSize = 40
const sample = () => [
  ['Pride and Prejudice', 'Jane Austen'],
  ['Project Hail Mary', 'Andy Weir'],
  ['The Great Gatsby', 'F. Scott Fitzgerald'],
  ['The Wild Robot', 'Peter Brown'],
  ['Frankenstein', 'Mary Shelley'],
  ['The Secret Garden', 'Frances Hodgson Burnett'],
  ['The Time Machine', 'H. G. Wells'],
  ['Circe', 'Madeline Miller'],
  ['Anne of Green Gables', 'L. M. Montgomery']
].map(([title, author], i) => ({title, author, shelf: i < 6 ? 'to-read' : 'read', state: 0}))

let books = sample(), cards = [], demo = true, shelf = 'to-read', page = 0
let catalog, catalogFailed = false, matches = new Map(), pendingBook, importId = 0
const notice = message => { $('notice').textContent = message }
const libraryName = code => Object.hasOwn(libraries, code) ? libraries[code] : code + '.overdrive.com'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const use = document.createElementNS(ns, 'use')
  use.setAttribute('href', '#' + name)
  svg.setAttribute('aria-hidden', 'true')
  svg.append(use)
  return svg
}
function link(href, label, className) {
  const node = el('a', className, label)
  node.href = href
  node.target = '_blank'
  node.rel = 'noopener noreferrer'
  node.append(icon('arrow'))
  return node
}

function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(key))
    if (!data) return
    if (!Array.isArray(data.books) || !data.books.length || data.books.length > maxBooks ||
        !Array.isArray(data.cards) || !data.cards.every(validCode)) throw new Error()
    books = data.books.map(({title, author, shelf, state}) => {
      if (!clean(title) || !['to-read', 'read'].includes(shelf) || !Number.isInteger(state) || !states[state]) throw new Error()
      return {title: clean(title), author: clean(author), shelf, state}
    })
    cards = data.cards
    demo = false
    $('remember').checked = true
    if (!books.some(b => b.shelf === shelf)) shelf = 'read'
  } catch {
    notice('Saved books couldn’t be loaded. You can still use a temporary shelf.')
  }
}

// A second open tab must never recreate data after a reader clears it.
window.addEventListener('storage', event => {
  if ((event.key === key || event.key === null) && $('remember').checked) {
    $('remember').checked = false
    notice('Saved data changed in another tab. This copy is temporary. Reload to see the latest shelf.')
  }
})

function save() {
  if (demo || !$('remember').checked) return
  try {
    localStorage.setItem(key, JSON.stringify({books, cards}))
  } catch {
    $('remember').checked = false
    forget()
    notice('Your browser couldn’t save this shelf. Changes are temporary.')
  }
}
function forget() {
  try {
    localStorage.removeItem(key)
  } catch {
    notice('Storage is blocked. Clear site data in your browser to remove any saved copy.')
  }
}

function openDialog(id) {
  const active = document.querySelector('dialog[open]')
  if (active) active.close()
  const dialog = $(id)
  const error = dialog.querySelector('.error')
  if (error) error.textContent = ''
  if (id === 'libraryBox') {
    $('librarySearch').value = ''
    renderLibraries()
  }
  dialog.showModal()
  if (id === 'pasteBox') $('titles').focus()
}
for (const dialog of all('dialog')) {
  dialog.setAttribute('aria-labelledby', dialog.id + '-title')
  dialog.querySelector('h2').id = dialog.id + '-title'
  const close = el('button', 'close')
  close.setAttribute('aria-label', 'Close')
  close.append(icon('x'))
  dialog.append(close)
  close.onclick = () => dialog.close()
  dialog.onclick = e => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  }
}
for (const button of all('[data-open]')) button.onclick = () => {
  if (button.dataset.open === 'libraryBox' && !button.closest('#catalogBox')) pendingBook = undefined
  openDialog(button.dataset.open)
}
for (const button of all('[data-close]')) button.onclick = () => button.closest('dialog').close()
$('remember').onchange = () => {
  notice('')
  if ($('remember').checked) save()
  else forget()
}
$('clear').onclick = () => {
  $('clearBox').close()
  books = sample()
  cards = []
  pendingBook = undefined
  $('whichBook').textContent = ''
  $('catalogs').replaceChildren()
  $('selected').replaceChildren()
  $('choices').replaceChildren()
  $('titles').value = $('librarySearch').value = ''
  $('remember').checked = false
  demo = true
  notice('')
  forget()
  refresh('to-read')
  window.scrollTo(0, 0)
}

function acceptBooks(incoming) {
  const previous = demo ? 0 : books.length
  books = demo ? incoming : combine(books, incoming)
  demo = false
  document.querySelector('dialog[open]')?.close()
  const count = books.length - previous
  notice(count ? 'Added ' + count.toLocaleString() + (count === 1 ? ' book.' : ' books.') : 'These books are already on your shelf.')
  save()
  refresh(incoming.some(b => b.shelf === 'to-read') ? 'to-read' : 'read')
  $('shelfTitle').focus({preventScroll: true})
  window.scrollTo(0, 0)
}
$('pasteAdd').onclick = () => {
  try { acceptBooks(readTitles($('titles').value)) }
  catch (err) { $('pasteBox').querySelector('.error').textContent = err.message }
}
$('pasteBox').onclose = () => { $('titles').value = '' }
$('importer').onclose = () => {
  ++importId
  $('progress').textContent = ''
  $('file').value = ''
}

async function importFile(file) {
  const id = ++importId
  const error = $('importer').querySelector('.error')
  error.textContent = ''
  try {
    if (file.size > maxBytes) throw new Error('This file is over 32 MB. Choose a smaller export or paste titles.')
    $('progress').textContent = 'Reading your shelves on this device…'
    const text = await file.text()
    if (id !== importId) return
    acceptBooks(readGoodreads(text))
  } catch (err) {
    if (id === importId) error.textContent = err.message
  } finally {
    if (id === importId) {
      $('progress').textContent = ''
      $('file').value = ''
    }
  }
}
$('file').onchange = () => { if ($('file').files.length) importFile($('file').files[0]) }
window.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  if (!document.querySelector('dialog[open]')) openDialog('importer')
})
window.addEventListener('drop', event => {
  if (!event.dataTransfer.files.length) return
  event.preventDefault()
  if (!$('importer').open) openDialog('importer')
  importFile(event.dataTransfer.files[0])
})

function renderLibraries() {
  $('selected').replaceChildren()
  for (const code of cards) {
    const pill = el('button', 'chosen', libraryName(code))
    pill.setAttribute('aria-label', 'Remove ' + libraryName(code))
    pill.append(icon('x'))
    pill.onclick = () => toggleLibrary(code)
    $('selected').append(pill)
  }
  const search = $('librarySearch').value.trim()
  const custom = libraryCode(search)
  const list = custom ? [custom] : Object.keys(libraries)
    .filter(code => normalize(code + ' ' + libraryName(code)).includes(normalize(search)))
  $('choices').replaceChildren()
  for (const code of list) {
    const button = el('button', 'choice', libraryName(code))
    button.setAttribute('aria-pressed', cards.includes(code))
    if (cards.includes(code)) button.append(icon('check'))
    button.onclick = () => toggleLibrary(code)
    $('choices').append(button)
  }
  if (!list.length) $('choices').append(el('p', '', 'No match. Paste a link from your library’s Libby or OverDrive catalog.'))
}
function toggleLibrary(code) {
  if (cards.includes(code)) cards = cards.filter(value => value !== code)
  else cards.push(code)
  save()
  renderLibraries()
  render()
}
$('librarySearch').oninput = renderLibraries
$('done').onclick = () => {
  $('libraryBox').close()
  if (pendingBook && cards.length) showCatalogs(pendingBook)
}
function showCatalogs(book) {
  pendingBook = book
  if (!cards.length) return openDialog('libraryBox')
  $('whichBook').textContent = [book.title, book.author].filter(Boolean).join(' · ')
  $('catalogs').replaceChildren(...cards.map(code => link(searchUrl(book, code), libraryName(code), 'choice')))
  openDialog('catalogBox')
}

function matchAll() {
  matches = new Map()
  if (!catalog) return
  for (const book of books) {
    const recording = matchBook(catalog, book)
    if (recording) matches.set(book, recording)
  }
}
function refresh(nextShelf) {
  shelf = nextShelf
  page = 0
  $('filterBy').value = 'all'
  $('search').value = ''
  $('hero').hidden = !demo
  $('savedActions').hidden = demo
  $('shelfTitle').textContent = demo ? 'Sample shelf' : 'Your shelf'
  matchAll()
  render()
}
function duration(seconds) {
  const minutes = Math.max(1, Math.floor(seconds / 60))
  return (minutes >= 60 ? Math.floor(minutes / 60) + 'h ' : '') + minutes % 60 + 'm'
}

function bookRow(book, idx) {
  const row = el('li', 'row')
  const identity = el('div', 'identity')
  const cover = el('div', 'cover cover' + idx % 6)
  cover.setAttribute('aria-hidden', 'true')
  cover.append(el('span', '', book.title.slice(0, 50)), icon('wave'))
  const text = el('div')
  text.append(el('h3', '', book.title), el('span', 'author', book.author || 'Author unknown'))
  identity.append(cover, text)
  const recording = matches.get(book)
  const free = el('div', 'free')
  if (recording) {
    const [title, author, path, seconds] = recording
    const play = link('https://librivox.org/' + path + '/', 'LibriVox', 'play')
    play.prepend(icon('play'))
    play.title = title + ' by ' + author
    play.setAttribute('aria-label', 'Open ' + play.title + ' on LibriVox')
    free.append(play, el('span', 'duration', duration(seconds)))
  } else {
    free.append(el('span', 'unmatched', catalog ? 'No free match' : catalogFailed ? 'Index unavailable' : 'Checking…'))
  }
  const catalogs = el('div', 'catalogs')
  const library = cards.length === 1 ? link(searchUrl(book, cards[0]), 'Libby', 'catalog libby') : el('button', 'catalog libby', 'Libby')
  if (cards.length !== 1) {
    library.append(icon('down'))
    library.onclick = () => showCatalogs(book)
  }
  library.setAttribute('aria-label', 'Search Libby for ' + book.title)
  const spotify = link(searchUrl(book), 'Spotify', 'catalog spotify')
  spotify.setAttribute('aria-label', 'Search Spotify for ' + book.title)
  catalogs.append(library, spotify)
  const status = el('label', 'select status')
  const select = el('select')
  select.setAttribute('aria-label', 'Your result for ' + book.title)
  states.forEach((state, index) => select.append(new Option(state, index)))
  select.value = book.state
  select.onchange = () => {
    book.state = Number(select.value)
    save()
    if ($('filterBy').value !== 'all') render()
  }
  status.append(select, icon('down'))
  row.append(identity, free, catalogs, status)
  return row
}

function render() {
  $('libraryName').textContent = cards.length > 1 ? cards.length + ' libraries' : cards.length ? libraryName(cards[0]) : 'Choose library'
  const count = matches.size
  $('summary').disabled = !count
  $('summary').textContent = catalog ? count.toLocaleString() + ' possible free ' + (count === 1 ? 'match' : 'matches') + ' on LibriVox.'
    : catalogFailed ? 'The free catalog couldn’t load. Reload to retry.' : 'Checking the free LibriVox catalog…'
  const term = normalize($('search').value)
  const filter = $('filterBy').value
  for (const tab of all('[data-shelf]')) {
    const value = tab.dataset.shelf
    tab.setAttribute('aria-pressed', value === shelf)
    tab.querySelector('span').textContent = (value === 'all' ? books.length : books.filter(b => b.shelf === value).length).toLocaleString()
  }
  const visible = books.filter(book => {
    if (shelf !== 'all' && book.shelf !== shelf) return false
    if (term && !normalize(book.title + ' ' + book.author).includes(term)) return false
    switch (filter) {
      case 'free': return matches.has(book)
      case 'unchecked': return book.state === 0
      case 'found': return [1, 2, 3].includes(book.state)
      case 'hold': return book.state === 4
      case 'none': return book.state === 5
      default: return true
    }
  })
  page = Math.max(0, Math.min(page, Math.ceil(visible.length / pageSize) - 1))
  const start = page * pageSize
  const end = Math.min(visible.length, start + pageSize)
  $('books').replaceChildren(...visible.slice(start, end).map((book, i) => bookRow(book, start + i)))
  $('empty').hidden = !!visible.length
  $('prev').hidden = $('next').hidden = visible.length <= pageSize
  $('prev').disabled = page === 0
  $('next').disabled = end >= visible.length
  $('range').textContent = (visible.length > pageSize ? (start + 1) + '–' + end + ' of ' : '') +
    visible.length.toLocaleString() + (visible.length === 1 ? ' book' : ' books')
}
for (const button of all('[data-shelf]')) button.onclick = () => {
  shelf = button.dataset.shelf
  page = 0
  render()
}
$('search').oninput = $('filterBy').onchange = () => { page = 0; render() }
$('summary').onclick = () => {
  shelf = 'all'
  page = 0
  $('search').value = ''
  $('filterBy').value = 'free'
  render()
}
$('reset').onclick = () => refresh('all')
for (const button of [$('prev'), $('next')]) button.onclick = () => {
  page += button.id === 'next' ? 1 : -1
  render()
  $('shelfTitle').focus()
  $('shelf').scrollIntoView()
}

restore()
refresh(shelf)
import('./catalog.js').then(({default: recordings}) => {
  catalog = makeIndex(recordings)
  matchAll()
  render()
}).catch(() => { catalogFailed = true; render() })
