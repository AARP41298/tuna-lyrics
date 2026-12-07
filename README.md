# Tuna Lyrics (tuna-lyrics)

Lyrics display for Tuna.\
Inspired by https://github.com/univrsal/tuna \
99% of the code stolen from https://github.com/th-ch/youtube-music 

 


# Install
1. Download from [releases](https://github.com/AARP41298/tuna-lyrics/releases)
2. Unzip.
3. Mount in an http server: install one of these, then double-click `Tuna Server.bat` in the unzipped folder.\
   It uses the first one it finds and always serves on port 8000, so the OBS URL is the same with any of them: `http://localhost:8000/#/`
    - [simple-http-server](https://github.com/TheWaWaR/simple-http-server)
    - [Python](https://www.python.org/)
    - [Node](https://nodejs.org/es): `npm install --global serve`

   Or run one by hand:
    - simple-http-server: `x86_64-pc-windows-msvc-simple-http-server.exe -i -p 8000 "C:\foo\bar\tuna-lyrics"`
    - Python: `py -m http.server 8000 --directory "C:\foo\bar\tuna-lyrics"`
    - Node: `serve -l 8000 "C:\foo\bar\tuna-lyrics"`
4. Add a browser source in OBS using that URL.
![image](https://github.com/user-attachments/assets/a0e57ba9-51ba-440a-9a66-ffb6c7667ff4)


# Params
You can personalize how the lyrics are visualized.
| Param | Description   | Default     | Default example | Use example |
| ----- | -------- | ----------- | ------ | ------ |
| defaultText | The text to visualize if theres an empty line  |   ♪    | ![image](https://github.com/user-attachments/assets/483d8dbc-366a-4b58-a2d7-7d1c7a4ff56e) | defaultText=🎵 ![image](https://github.com/user-attachments/assets/0e66dce0-7faf-4b8e-ab50-8578b9d9fcb9) |
|   smallKanji  | Makes kanji smaller | false | ![image](https://github.com/user-attachments/assets/9d054791-6488-4e2f-8666-8f93ce7fc800) | smallKanji=true ![image](https://github.com/user-attachments/assets/865eaf0b-91b8-41a5-ade4-e4cb2590758c) |
| koreanRomanizer | Korean romanization: `laotouzi` ([McCune-Reischauer with sound changes](https://github.com/AARP41298/laotouzi2), as sung) or `es-hangul` (Revised Romanization) | laotouzi | sigani chinado naega sŏllel su itke | koreanRomanizer=es-hangul <br> siganni jinado naega seollel su itge |
| focus | Where the current line is kept: `center` of the overlay, or `top` so a short overlay doesn't cut long lines. With `top`, the loading face and the *No lyrics found* / *No synced lyrics found* messages sit at the top too | center | | focus=top |
| sideMargin | Space kept free on the left and right; lines wrap inside it. A number is px; any CSS length works (`5%`, `3vw`, `2rem`) | 0 | | sideMargin=50 |
## How to use?
Write them in the url after `#/?`, joined with `&`, like this: http://localhost:8000/#/?defaultText=🎵&smallKanji=true \
Or with the newer params: http://localhost:8000/#/?focus=top&sideMargin=50&koreanRomanizer=es-hangul

Params apply as soon as the URL changes, without reloading the page: the lyrics redraw with the new settings and keep the song's position.

NOTE: In OBS, refresh the cache after updating to a new version.\
![image](https://github.com/user-attachments/assets/a0ae6239-2a2b-4e9b-9ad2-f273fb07dc50)



# DEV
## Install the dependencies
```bash
yarn
# or
npm install
```

### Start the app in development mode (hot-code reloading, error reporting, etc.)
```bash
quasar dev
```


### Lint the files
```bash
yarn lint
# or
npm run lint
```


### Format the files
```bash
yarn format
# or
npm run format
```


### Build the app for production
```bash
quasar build
```

### Customize the configuration
See [Configuring quasar.config.js](https://v2.quasar.dev/quasar-cli-vite/quasar-config-js).
