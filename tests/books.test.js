import test from 'node:test'
import assert from 'node:assert/strict'
import {combine, libraryCode, makeIndex, matchBook, readGoodreads, readTitles, searchUrl, validCode} from '../public/books.js'
import {libraries} from '../public/libraries.js'
import recordings from '../public/catalog.js'

const header = '\uFEFF"Title","Author","Exclusive Shelf","My Review","Private Notes"\r\n'
test('Goodreads import discards other shelves, private columns and duplicate rows', () => {
  const line = '"A ""Story"", Told",Jane Reader,to-read,"not public,\r\nline two",secret\r\n'
  assert.deepEqual(readGoodreads(header + line + line + 'Another,Some Writer,currently-reading,,\r\nBook,Writer,read,,x'), [
    {title: 'A "Story", Told', author: 'Jane Reader', shelf: 'to-read', state: 0},
    {title: 'Book', author: 'Writer', shelf: 'read', state: 0}
  ])
})

test('unexpected, empty and unfinished files fail without exposing input', () => {
  assert.throws(() => readGoodreads('Title,Author\nx,y'), /Exclusive Shelf/)
  assert.throws(() => readGoodreads(header), /No books/)
  assert.throws(() => readGoodreads(header + '"Unclosed,Writer,read'), /quoted field/)
  assert.throws(() => readTitles(' \n '), /one title/)
})

test('paste handles a missing author, tabs, accents and repeated books', () => {
  const books = readTitles('My book by Renée Smith\nWords\tA. Writer\nJust a title\nmy book by RENÉE Smith')
  assert.equal(books.length, 3)
  assert.equal(books[0].author, 'Renée Smith')
  assert.equal(books[1].author, 'A. Writer')
  assert.equal(books[2].author, '')
  books[0].state = 3
  assert.equal(combine(books, readTitles('My book by Renée Smith'))[0].state, 3)
})

test('only structurally valid catalog addresses can be added', () => {
  for (const code of Object.keys(libraries)) assert.ok(validCode(code))
  for (const url of ['https://libbyapp.com/library/sdcl/title/123', 'sdcl.overdrive.com/', 'https://SDCL.overdrive.com/search']) {
    assert.equal(libraryCode(url), 'sdcl')
  }
  for (const url of ['https://example.org/sdcl', 'https://sdcl.overdrive.com.bad.test',
    'https://person@sdcl.overdrive.com', 'javascript:alert(1)', 'https://libbyapp.com/library/evil.com',
    'https://bad.example.overdrive.com']) assert.equal(libraryCode(url), undefined)
  assert.throws(() => searchUrl({title: 'Test'}, 'evil.net/'))
})

test('search terms remain one URL component and the library search requests audiobooks', () => {
  const book = {title: 'Red & Blue / A? (Series, #2)', author: 'Jo #1'}
  const library = new URL(searchUrl(book, 'sdcl'))
  assert.equal(library.host, 'sdcl.overdrive.com')
  assert.equal(library.searchParams.get('query'), 'Red & Blue / A? Jo #1')
  assert.equal(library.searchParams.get('mediaTypes'), 'audiobook')
  const spotify = new URL(searchUrl(book))
  assert.equal(spotify.host, 'open.spotify.com')
  assert.equal(spotify.pathname.split('/').length, 4)
  assert.equal(decodeURIComponent(spotify.pathname.split('/')[2]), 'Red & Blue / A? Jo #1')
})

test('bundled catalog matches editions conservatively and only by title and author', () => {
  const index = makeIndex(recordings)
  assert.ok(index.size > 10000)
  const examples = ['Frankenstein by Mary Shelley', 'Anne of Green Gables (Anne, #1) by L.M. Montgomery',
    'The Adventures of Sherlock Holmes by Arthur Conan Doyle', 'The Time Machine by H. G. Wells']
  for (const book of readTitles(examples.join('\n'))) assert.ok(matchBook(index, book), book.title)
  for (const book of readTitles('Frankenstein\nFrankenstein by Jane Austen\nAn imaginary book by Mary Shelley')) {
    assert.equal(matchBook(index, book), undefined)
  }
})
