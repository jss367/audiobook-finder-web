# Audiobook Finder

[Open Audiobook Finder](https://jss367.github.io/audiobook-finder-web/) and try the sample shelf. No account, install or API key required.

## Find something to listen to

1. Paste titles, one per line, in the form `Pride and Prejudice by Jane Austen`. Or choose **Export Library** on the [Goodreads Import/Export page](https://www.goodreads.com/review/import) and drop the downloaded CSV into Audiobook Finder.
2. Select **Want to Read** or **Read**. The free matches link shows possible LibriVox recordings across both shelves. Open a recording to check the edition and listen.
3. Choose one or more libraries by name or paste a library address such as `libbyapp.com/library/sdcl`. Pick **Libby** to search the library’s OverDrive audiobook catalog or **Spotify** to search its audiobook section.
4. Mark what you find. Filter the shelf to revisit holds, find something now or pick up with unchecked titles.

The app automatically compares titles and authors with a snapshot of English-language LibriVox recordings. Differences between editions can cause missed or incorrect matches. Each Libby and Spotify link runs a search for one book when you open it. Check availability, wait times and subscription coverage with the provider. There is no background sign-in or live catalog scan.

## Privacy

Importing and matching happen in your browser. The app takes only title, author and shelf from a Goodreads file. It skips reviews, ratings, notes and other shelves. External links open without a referrer. The destination receives the selected book’s search terms or recording address.

Storage is off by default. **Remember on this device** saves those three fields, your manual results and your library codes in local storage. Anyone using the same browser profile or code running on the same origin could read them. **Clear data** erases this app’s stored copy. It cannot erase browser history, searches already sent to another site or a copy still open in another tab.

GitHub Pages handles ordinary page requests. The app has no backend, analytics, remote fonts or cover requests. A content security policy blocks outgoing data connections. Please use invented examples in bug reports and never attach a personal export.

## Run and test

Serve `public/` over HTTP. For example, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory public` and open [localhost](http://127.0.0.1:8000/). The app has no build step or runtime package dependencies.

Run `npm test` with Node.js 22 or later for the importer, link and matching tests. To run browser tests, install the Python Playwright package and its Chromium and WebKit browsers, then run `python3 tests/browser.py`. The tests serve static assets from memory and use synthetic data.

## Data and credits

The included index covers 18,562 English recordings from the [LibriVox catalog](https://librivox.org/), retrieved December 29, 2026. It stores titles, authors, recording paths and durations. Audiobook Finder distributes no audio. Thanks to the volunteer readers and catalog maintainers.

Run `npm run catalog` only when preparing a fresh snapshot. The script reads the [public API](https://librivox.org/api/info) in batches of 500, waits between requests and caches completed responses in `.cache/` so an interrupted download can resume. Use a fresh cache for a new snapshot. Review the [LibriVox API guidance](https://librivox.org/2026/09/16/librivox-api-update/) before setting up recurring updates.

The original code and illustrations are available under the [MIT License](LICENSE). Fraunces and DM Sans are bundled under their respective [Fraunces](public/fonts/fraunces-OFL.txt) and [DM Sans](public/fonts/dm-sans-OFL.txt) SIL Open Font Licenses. This independent project has no affiliation with Goodreads, OverDrive, Libby, Spotify or LibriVox.
