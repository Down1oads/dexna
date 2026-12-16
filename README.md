<p align="center"><img src="assets/logo.svg" width="88" alt="Dexna logo"></p>

<h1 align="center">Dexna</h1>
<p align="center"><b>A code editor and runner that lives entirely in your browser.</b><br>
Write and run Python, JavaScript, TypeScript, Lua (and LÖVE-style Lua games), SQL, PowerShell, Scheme, Forth, Prolog, AWK, Tcl, bc, Befunge, jq, CoffeeScript, WebAssembly text, GLSL shaders, MIPS and 6502 assembly, Ink stories, Logo, BASIC, Batch, Brainfuck and web pages (HTML/CSS, with game engine starters) on your device, plus 48 more languages online: C#, Java, C++, Go, Rust, CUDA, Julia, Zig, Carbon and more.<br>
No install, no account.</p>

---

## Getting started

Open the site and pick a language on the Home page (**More...** lists every other language). Like Visual Studio and VS Code, Dexna starts the project with that language's preset: C# gets the Console App template (`namespace`, `class Program`, `static void Main`), Java a `Main` class, C and C++ a `main` function, Go `package main`, a web page VS Code's `!` HTML boilerplate with `style.css` and `script.js`, and so on. The cursor is placed where you write your code. Every preset compiles and runs as-is. Press **F5** or **Ctrl+Enter** to run it. The examples are on the Home page too, and Home is always one click away on the Dexna logo or under **Help > Home**.

You do not need boilerplate in the compiled languages. In C#, Java, C, C++, Go, Rust and Kotlin you can write just the statements:

```csharp
Console.WriteLine("Hello, world!");
```

If the file has no `Main`/`main`, Dexna adds the missing entry point and imports for you (and maps any compiler error back to your own line numbers). Write your own `Main` and Dexna leaves your code alone.

## Languages

### On your device

Your code never leaves the browser.

| Language | Runs with | Editor support |
| --- | --- | --- |
| Python 3.12 | Pyodide (WebAssembly) | Completion, hover, signatures, go to definition, rename, live errors (pyflakes), format (black, isort), snippets, outline, debugger, console, plots, packages |
| JavaScript | Your browser, in a worker | Completion, hover, errors and rename from the TypeScript service, format, snippets, outline. ES modules across files, top-level `await`, `input()`, npm packages by name |
| TypeScript | The editor's TypeScript compiler | Everything JavaScript has, plus live type checking. Type errors never block a run |
| Lua 5.4 | wasmoon (WebAssembly) | Standard library and your own functions in completion, hover docs, parameter hints, syntax errors as you type, format (StyLua), snippets, outline. `require` between files |
| SQL | SQLite (WebAssembly) | Keyword, function, table and column completion (from your own `CREATE TABLE`), hover docs, format (sql-formatter), snippets, outline |
| Batch (`.bat`, `.cmd`) | A built-in interpreter | Highlighting, snippets, completion. `echo`, `set`, `set /a`, `set /p`, `if` (strings, numbers, `exist`, `defined`, `errorlevel`, `else`), `for` (lists, `/l`, `/f`, wildcards), `goto`, `call :label` and other `.bat` files, `shift`, `setlocal enabledelayedexpansion` (`!var!`), `%var:a=b%`, `%~dp0`, pipes, `&&`, `||`, redirects, `choice`, `find`, `findstr`, `sort`, `type`, `copy`, `dir`. Your project's files are the disk. `timeout` and `ping` waits are cut to a few seconds |
| Brainfuck (`.bf`) | A built-in interpreter | Colored commands. 30,000 byte cells that grow, `,` reads from the input box, unmatched brackets are reported with their line |
| PowerShell (`.ps1`) | A built-in interpreter | Highlighting, snippets, completion. Variables and `"$interpolation"`, `$( )`, arrays, hashtables, `[PSCustomObject]`, pipelines (`Where-Object`, `ForEach-Object`, `Select-Object`, `Sort-Object`, `Group-Object`, `Measure-Object`, `Format-Table`), functions and `param()` blocks, `if`/`switch`/loops, `try`/`catch`/`finally`, `-eq -like -match -replace -split -join -f`, `[Math]`, `[string]`, `[datetime]`, `ConvertTo-Json`, `Read-Host`, `Get-Content` and friends over your project's files. Not a full PowerShell: no modules, classes or remoting |
| Scheme (`.scm`, `.ss`) | A built-in interpreter | Highlighting, snippets, completion. `define`, `lambda`, `let` forms, named `let`, `do`, `cond`/`case`, quasiquote, `define-record-type`, `syntax-rules` macros, `call/cc` (escape only), `guard`, `delay` and streams, hash tables, strings, vectors, `load`. Tail calls are proper and deep recursion works. Numbers are floating point |
| Forth (`.fth`, `.4th`) | A built-in interpreter | Highlighting, snippets. Stack words, math, `:` definitions, `IF`/`DO`/`BEGIN` loops (also at the top level), `CASE`, `VARIABLE`, `CONSTANT`, `VALUE`, `CREATE`/`ALLOT`, `."`, `S"`, `TYPE`, `.S`, `ASK` for input. 32-bit cells; no floating point, files or `DOES>` |
| Prolog (`.pro`, `.prolog`) | A built-in interpreter | Highlighting, snippets. Follows SWI-Prolog: facts and rules, backtracking, cut, if-then-else, negation, `catch`/`throw`, `assert`/`retract`, DCG rules, `op/3`, strings, big integers, `findall`/`bagof`/`setof`/`aggregate_all`, `format/2`, assoc lists and the usual list library. Put queries in the file as `?- member(X, [1,2,3]).` and the answers print like the SWI-Prolog prompt; `:- initialization(main).` runs `main` after loading. No modules or tabling; `read/1` needs Full mode. |
| AWK (`.awk`) | A built-in interpreter | Highlighting, snippets, completion. POSIX awk with the common gawk extras: patterns and actions, `BEGIN`/`END`, ranges, fields and `NF`, `FS`/`OFS`/`RS`, associative and multi-dimensional arrays, functions, `printf`, `getline`, `split`, `sub`/`gsub`/`gensub`, `match`, `asort`. Name input files in a comment (`# input: data.txt`); without one, lines are read from the terminal. No `system()` or pipes |
| Tcl (`.tcl`) | A built-in interpreter | Highlighting, snippets. Tcl 8.6: `set`, `expr` (with big integers), `if`/`while`/`for`/`foreach`/`lmap`, `proc` with defaults and `args`, `upvar`/`uplevel`/`global`, lists, dicts, arrays, `string`, `format`/`scan`, `regexp`/`regsub`, `switch`, `catch`/`try`/`throw`, `apply`, `gets stdin`. No Tk, files on disk or namespaces |
| bc (`.bc`) | A built-in interpreter | Highlighting, snippets. Arbitrary precision numbers with `scale` digits after the point, variables, arrays, `define` with `auto`, `if`/`while`/`for`, `ibase`/`obase`, `print`, and the math library (`s c a l e sqrt`) |
| Befunge-93 (`.bf93`, `.b93`) | A built-in interpreter | Colored instructions. The 80×25 grid (bigger programs fit), self-modifying `p`/`g`, `&` and `~` read from the terminal |
| jq (`.jq`) | A built-in interpreter | Highlighting, snippets, completion. The jq 1.7 language: paths and assignment (`=`, `|=`, `+=`, `//=`, `del`, `paths`, `getpath`/`setpath`), `def` with filter and `$value` parameters, `reduce`, `foreach`, `if`/`elif`, `try`/`catch`, `?`, `//`, `label`/`break`, destructuring (`as [$a, {b: $c}]`, `?//`), string interpolation and `@csv @tsv @json @html @uri @sh @base64`, regexes (`test`, `match`, `capture`, `scan`, `sub`, `gsub`, `splits`), dates (`strftime`, `strptime`, `todate`), `limit`/`first`/`until`/`repeat`, `tostream`/`fromstream`, `input`/`inputs`, `$ENV`, and the rest of the standard library. Name the JSON input in a comment (`# input: data.json`); options go in `# options: -r -c -s -n -j -S --tab -R`, variables in `# arg: name value` and `# argjson: name {...}`. Checked against jq 1.7 itself |
| CoffeeScript (`.coffee`, `.litcoffee`) | The CoffeeScript 2 compiler, then your browser in a worker | Highlighting. Runs like a JavaScript file: `console.log` and `prompt()` use the terminal, `import` works between `.coffee`, `.js` and `.ts` files, and errors point at the CoffeeScript line. Web pages can load `.coffee` scripts too |
| GLSL shaders (`.frag`, `.glsl`) | WebGL, in the web preview | Highlighting, snippets, completion. A pixel shader fills the preview and follows your edits as you type, keeping its clock (while there is an error the last version that compiled stays on screen and the error is marked at its line). Shadertoy style (`mainImage` with `iTime`, `iTimeDelta`, `iFrame`, `iResolution`, `iMouse`, `iDate`, `iChannel0` to `3`) or a whole shader with `void main()` (GLSL ES 1.0 or 3.00, with `u_time`, `u_resolution` and `u_mouse` as in The Book of Shaders). A line like `// iChannel0: images/rock.png` turns a project image into a texture. Pause, Restart, and Save PNG stores the frame in `shots/` |
| MIPS assembly (`.s`, `.mips`) | A built-in assembler and simulator, like MARS and SPIM | Highlighting, snippets, completion. Registers by name or number, `.data`/`.text`, `.word .half .byte .float .double .ascii .asciiz .space .align`, `.eqv`, `.include`, `.macro`, integer and floating-point (single and double) instructions, the usual pseudo-instructions (`li la move blt bge subi rem mul`...) and the MARS/SPIM system calls (print and read numbers and strings, `sbrk`, exit, time, random numbers). Runtime errors such as overflow, a bad or unaligned address or dividing by zero stop at the line with the registers listed; a program that prints nothing shows the registers it changed. Runs millions of instructions a second |
| WebAssembly text (`.wat`, `.wast`) | wabt compiles it, your browser runs it, in a worker | Highlighting, snippets, completion. The `main`, `_start` or `run` export is called (its result is printed). Output and input through `env` imports (`print(ptr, len)`, `println`, `print_str`, `print_i32`/`i64`/`f32`/`f64`, `print_char`, `print_hex`, `read_i32`, `read_f64`, `random`, `now`) and `console.log`, and WASI `fd_write`, `fd_read`, `proc_exit`, `random_get` and `clock_time_get`, so WASI hello-world programs run. Compile errors are marked at their line; an unknown import says which ones exist |
| 6502 assembly (`.s65`, `.a65`, `.6502`) | A built-in assembler and an emulated 6502, in the web preview | Highlighting, snippets, completion. A two-pass assembler (labels, `define`, `NAME = value`, `*=`/`.org`, `.byte`/`dcb`, `.word`, `.asciiz`, `.fill`, expressions with `<` and `>` for the low and high byte) with errors marked at their line. The machine has a 32×32 screen of 16 colors at `$0200-$05FF`, a random byte at `$FE`, the last key at `$FF` (arrows are `$80-$83`) and character output at `$F001`. Run, Pause, Step and Reset, registers and flags, the current source line and a memory viewer. The CPU passes Klaus Dormann's 6502 functional test |
| Ink (`.ink`) | inkjs, in the web preview | Highlighting, snippets, completion. Branching stories with knots, stitches, choices, gathers, variables, conditions and functions play beside the editor with Back (undo a choice), Restart and a list of the story's variables. `INCLUDE` other `.ink` files; running an included file plays the story that includes it. Errors and warnings are marked at their line |
| Logo (`.logo`, `.lg`) | A built-in interpreter, drawing in the web preview | Turtle graphics: `fd bk lt rt pu pd setpc setpensize setbg arc circle label filled home cs`, `repeat`, `if`/`ifelse`, `for`, `while`, `make`, `to ... end` with inputs, `output`/`stop`, recursion, lists, math. Replay and Skip under the picture. One turtle, no files or sound |
| BASIC (`.bas` with line numbers) | A built-in interpreter | `PRINT`, `INPUT`, `IF/THEN/ELSE`, `FOR/NEXT`, `WHILE/WEND`, `GOTO`, `GOSUB`, `ON GOTO`, `DIM`, `DATA/READ`, `DEF FN`, string and math functions. A `.bas` file without line numbers still runs as FreeBASIC online. No graphics or sound |
| LÖVE games (`main.lua`) | wasmoon, in the web preview | A Lua file that uses `love.load`, `love.update` and `love.draw` runs as a game on a canvas: `love.graphics` (shapes, text, images, transforms), `love.keyboard`, `love.mouse`, `love.timer`, `love.math`, `love.audio`, `love.window`, `love.filesystem`, `require`, `conf.lua`. Images and sounds come from your project. No canvases, shaders, `love.physics` or fonts from files |
| HTML/CSS (web pages) | Your browser: a live preview beside the editor | HTML and CSS completion and formatting, **Emmet** like VS Code (`!` + Tab, `ul>li*3` + Tab), snippets. The page updates as you type, your CSS and script files are linked in, links between your pages work, `console.log` shows in the Terminal, `localStorage` is saved with the project. Libraries load from jsDelivr, unpkg or cdnjs. Scripts in TypeScript (`.ts`, `.tsx`, `lang="ts"`), JSX (`.jsx`, `type="text/babel"`) and CoffeeScript (`.coffee`) are compiled in the page. The pick button in the preview's title bar (or Preview: Pick an Element) highlights elements under the pointer; click one to jump to its tag in the HTML |

### Online

These cannot run inside a browser, so Dexna sends **the file you run, and any input you type**, to a public compile service. Dexna asks for your consent before the first online run, labels these languages everywhere, and lets you switch it off under **Settings > Languages**.

| Language | Service | Editor support |
| --- | --- | --- |
| C and C++ (GCC 16, C++23), Rust 1.100 | [Compiler Explorer](https://godbolt.org), then [Judge0](https://ce.judge0.com) | Completion for `std::`, stdio, string functions, macros and methods, hover docs, parameter hints, format (clang-format), snippets, outline |
| C#, Java, Swift, Dart, Visual Basic | Judge0 first (quick, older compilers). Code that needs a newer version runs again on Compiler Explorer (.NET 10, JDK 25, Swift 6.4, Dart 3.14) automatically | Completion for `Console`, `string`, `Math`, LINQ, `System.out`, `Arrays`, `Collections`, streams and more, hover docs, snippets, outline |
| Go 1.23, Kotlin 2.1, Scala, PHP 8.3 | Judge0 (Compiler Explorer as backup for Go) | Completion for common packages and functions, format (gofmt for Go), snippets, outline |
| Ruby 3.4, Perl 5.44, Haskell (GHC 9.12), Pascal, Fortran, OCaml 5.5, F#, D, COBOL | Compiler Explorer, then Judge0 | Highlighting, comment toggling, keyword completion and snippets |
| R, Elixir, Groovy, Clojure, Objective-C, Erlang, Common Lisp, Prolog, Bash, Assembly (NASM), FreeBASIC, Octave | Judge0 (Wandbox as backup for many) | Same |
| Julia, Zig, Crystal, Ada, Odin, Raku, Vala, Mojo, Modula-2 | Compiler Explorer (Wandbox as backup for Julia and Zig) | Same |
| Nim | Wandbox (slow: often 20 to 30 seconds) | Same |
| CUDA (NVCC 13.5 on a real GPU), Carbon, Hylo, Hook, CMake (script mode, also `CMakeLists.txt`), LLVM IR | Compiler Explorer | Same |

Files that are only edited, not run, get colors and comments too: JSX and TSX, Vue, Svelte, SCSS, Sass, Less, GraphQL, Dockerfile, Makefile, Protocol Buffers, Terraform (HCL), Solidity, GLSL, WGSL, CoffeeScript, Handlebars, Twig, Pug, Liquid, MDX, reStructuredText, SystemVerilog, Q#, Bicep, Cypher, SPARQL, Razor and MIPS assembly. Every language has its own file icon (a colored badge with a short label), and files known by their name (`Dockerfile`, `Makefile`, `CMakeLists.txt`, `.gitignore`) get theirs too.

Octave and Objective-C both use `.m`: a `.m` file is Objective-C when it has `#import`, `@interface` or `int main(...)`, and Octave otherwise (the same rule GitHub uses).

Each language uses whichever service runs current code fastest (checked with a modern-syntax program for every language). When you open a project, Dexna warms up the connection to its service, once you have agreed to online runs. These services are free and shared, so they can be slow or rate limited. If the main service is down, Dexna tries the next one, and if they are all unreachable it tries once more after a moment. Online programs cannot read input while running, so Dexna shows an input box before the run when the code reads from standard input.

## Assistant (free, runs on your device)

The chat icon in the activity bar (or **Ctrl+Alt+I**) opens the Assistant: a coding helper that runs **entirely in your browser**. There is no account, no API key and no cost.

- Pick a model and press **Download and start**. It downloads once (from Hugging Face), the browser caches it, and after that it starts offline.
  | Model | Download | Graphics memory |
  | --- | --- | --- |
  | Small (Qwen2.5-Coder 0.5B) | about 0.5 GB | 1 GB |
  | Medium (Qwen2.5-Coder 1.5B), recommended | about 1 GB | 1.6 GB |
  | Large (Qwen2.5-Coder 7B), gaming-class graphics cards only | about 4.5 GB | 5.1 GB |

  Graphics memory is what counts, not your computer's RAM: a model too big for the graphics card is very slow and can make the whole computer lag. The panel shows the speed of the last answer and suggests a smaller model when it is too slow. Graphics cards without 16-bit support use slightly larger 32-bit builds.
- It sees the open file (or just your selection) and, when you ask about an error, the output of your last run. Your code never leaves the browser.
- **Explain**, **Find bugs**, **Explain the error** and **Add comments** are one click, and the same entries are in the editor's right-click menu and the command palette.
- Code in an answer has **Copy**, **New file**, **Insert at cursor** / **Replace selection** and, for whole-file fixes, **Replace file**. Every change can be undone with Ctrl+Z.
- **Auto** (the switch at the top of the panel) makes it do the work: ask for a new program and it creates a project and types the code into the editor as it writes it; ask for a change and it rewrites the open file. A web page goes into `index.html`, `style.css` and `script.js`. Each write is one Ctrl+Z. While it types, that file is read-only. Slips small models make are repaired on the spot, and every repair is checked with the language's own parser so working code is never changed: in Python an extra closing bracket, a string split over two lines, an `else`/`elif`/`except` at the wrong indentation, a missing `:` or an unindented block; in JavaScript and web pages stray or mismatched brackets and split strings; if the file still has errors, Auto asks the model to fix them once by itself, and **Fix errors** on the card does it on demand.
- Answers are typed out smoothly, at a steady pace.
- It needs WebGPU: a recent Chrome or Edge on a computer. Phones and some older laptops cannot run it.
- These are small models, so they are best at explaining code, finding bugs and writing short pieces of code. Check what they suggest.

Built with [WebLLM](https://github.com/mlc-ai/web-llm) and [Qwen2.5-Coder](https://huggingface.co/Qwen) (Apache 2.0).

## Editor

- Monaco (the engine behind VS Code): multi-file projects with folders and tabs, breadcrumbs, minimap, sticky scroll, bracket pair colouring, multi-cursor, find and replace, code folding.
- **Snippets for every language**: type the trigger and press Tab (`main`, `for`, `class`, `cw`, `sout`, `forp`, `ct` and more). **Help > Languages and Snippets** lists them all.
- **73 colour themes** (46 dark, 27 light), including Black and White, White and Black (keywords in bold, icons in grey), Palenight, GitHub Dark and Dimmed, Kanagawa, Catppuccin Frappé and Macchiato, Ayu Dark, Tokyo Day, Nord Light, Flexoki and more: Settings > Appearance, or Ctrl+Shift+P > "Color Theme". The sun/moon button flips between your last dark and last light theme.
- **Looks** (Settings > Background and effects, or View > Choose a Look): one click sets a theme plus a matching animated background and effects. **Aurora**, **Deep space**, **Constellation** (points that link up and follow your mouse), **Synthwave** (a neon grid to the horizon), **Ocean**, **Code rain**, **Lagoon** (bubbles in a light theme), **Silk** (ribbons of light), **Sea of dots** (a rolling sea made of points), **Ripples** (click anywhere to make one), **Flow** (threads drifting on a current), **Rolling hills**, **Lava lamp**, **Plasma**, **Seaside** (waves in a light theme), **Soft light** and **Classic** (no effects).
- **Animated backgrounds** behind a see-through editor and panels: aurora, flowing gradient, constellation, starfield, waves, retro grid, code rain, bubbles, silk ribbons, sea of dots, ripples, flow field, rolling hills, lava lamp, plasma, hyperspace, spiral galaxy, meteor shower, topographic map, circuit board, hex grid pulses, glass shards, light beams, drifting clouds, rain on glass, thunderstorm, DNA helix, orbits, gradient mesh, bokeh lights, equalizer, or **your own image** (with blur). Sliders set the strength, the speed and how much the panels cover it; **Frosted glass** blurs it behind the side bar and panel. The animation runs at a gentle frame rate, pauses when the tab is hidden, and stays still when your system asks for reduced motion.
- **Fonts and shape**: 7 interface fonts and 10 code fonts (Fira Code, Source Code Pro, IBM Plex Mono and more), line spacing, sharp or rounded corners, and your own **accent color** with any theme.
- **Cursor effects**: a soft glow around the cursor, or sparks as you type.
- **Layout** (Settings > Layout): the side bar on the left or right, the panel at the bottom or on the right (both still resize by dragging), compact, normal or roomy spacing, interface and terminal text sizes, colorful, plain or no file icons, and hide the activity bar, the status bar or single activity bar icons.
- **More editor options**: rulers, cursor blinking and width, line highlight, indentation and bracket guides, folding, minimap side, scroll bar size, code font weight and letter spacing, tabs or spaces, closing brackets and quotes, suggestions while typing, Enter or Tab to accept, hover delay, Alt or Ctrl to add cursors, and trim trailing spaces or end with a newline on save.
- **Tabs and bars**: tab style (classic, pills, underline or minimal), when the close button shows, file icons on tabs, wrapping tabs onto more rows, or no tab bar at all (middle-click also closes a tab). Hide the breadcrumbs, show Run and Debug as icons only, pick which status bar items show, and add a clock.
- **Per-language indent sizes** (2 for JavaScript and web pages, 4 for Python, and so on), a **centered editor** column for wide screens, and your own **cursor** and **selection colors**.
- **A greeting**: put your name in Settings > Layout and the Home page says good morning (or afternoon, or evening).
- **Sounds for runs and saves**: a chime when a program finishes, a lower one when it fails, a soft tick on save. **Reduce motion** turns off animations and smooth scrolling everywhere.
- **Typing sounds**: soft clicks, a typewriter (with a bell on Enter), bubbles or a mechanical keyboard, with a volume slider.
- **Your own CSS** (Settings > Layout): restyle anything, applied as you type.
- **Export and import settings** (Settings > Data and privacy): your settings, themes, shortcuts, snippets, looks and templates in one file, for a backup or another device.
- **Extras** (Settings > Extras):
  - **Theme from a picture**: pick a wallpaper, photo or album cover and Dexna builds a whole color theme from it (every color checked to stay readable), and can use the picture as the background.
  - **Chroma accent**: the accent color slowly travels around the color wheel.
  - **Neon code**: the code glows in its own colors.
  - **Smooth cursor trail**: the cursor glides and leaves a short smear when it jumps.
  - **Screen filters**: retro CRT monitor, film grain, vignette, or a warm night light.
  - **Ambient sounds**: rain, ocean waves, a fireplace, brown noise or a space hum, all made in the browser.
  - **Day and night themes** that switch by the clock.
  - **Confetti** from the Run button when a program works.
  - **Focus mode** dims all but the block (or line) you are on; **typewriter scrolling** keeps your line in the middle of the screen; **rainbow indentation** colors each level.
  - The browser tab's icon takes on your accent color.
- **Landscape scenes**: a pine forest with mist, mountains with drifting clouds and birds, a mountain lake with reflections, an ocean sunset, desert dunes, a city at night with lights in the windows, underwater light rays with fish and kelp, star trails, a windy meadow, a koi pond (click to make a ripple), jellyfish, sky lanterns and a ringed planet. Each has a night version for dark themes and a day version for light ones, tinted by the theme's accent. Looks to match: Forest, Alpine, Mountain lake, Sunset beach, Dunes, Skyline, Deep sea, Night sky, Meadow, Koi pond, Jellyfish, Lantern festival and Ringed planet. Plus a waterfall with spray, a winter cabin with chimney smoke, a volcano with lava and embers, a tropical beach with swaying palms, northern lights, a night train, a lighthouse with a sweeping beam, a campfire, a black hole with a glowing disk, a sea of clouds at sunrise, hot air balloons and a wind farm, each with its own look.
- **Cozy and retro backgrounds**: a rainy night window with city lights and drops running down the glass, a snowy window with a candle on the sill, a fireplace, flickering neon signs in the rain, an anime sky with big clouds and power lines, an outrun sunset with a neon grid, and two pixel-art scenes (a city at night with a passing train, and a sunset over the sea). Each has a matching look.
- **Glossy and pixel backgrounds**: holographic ribbons, liquid glass, liquid chrome, satin (in your theme's colors), prism, liquid marble, glass orbs and layered waves; plus pixel-art ones: pixel marble, pixel waves, pixel holo, pixel fire and a turning pixel planet. Each has a matching look.
- **Calm backgrounds** that hardly move, so they never pull your eye from the code: graph paper, paper grain, a vignette, a large faint clock showing the time, today's moon phase, a zen garden, a breathing guide (in, hold, out, hold), a blueprint and terrazzo. They use your theme's colours, and the still ones are drawn once.
- **Solid color background**: fill the background with one plain colour. Settings > Background and effects has 16 swatches (blue, navy, sky blue, teal, green, forest green, red, crimson, orange, yellow, purple, pink, brown, grey, white, black) plus a picker for any colour, and there are one-click looks for blue, navy, teal, green, red, orange, purple and pink.
- **Fade backgrounds** that cross-fade slowly between sets of colours, about half a minute each: a sky through dawn, day, dusk and night, ocean blues, embers, neon, pastels, and two soft glows on black. Four come as dithered pixel art too (sky, neon, an ember glow and ocean bands). Each has a matching look.
- **Quiet pixel-art scenes** where almost nothing moves: a torii gate in a still lake (petals drift, the reflection ripples now and then), a lit cabin in the snow with chimney smoke, a lone tree on a hill with slow clouds or fireflies, a pine forest with fog sliding through, an aquarium with a few slow fish, a canyon with a winding river, a harbor with boats by a lamplit dock, a windmill turning over a wheat field, a bamboo grove, the view out of a cave with water dripping, town rooftops where lights go on and off, a stone bridge and willow mirrored in still water, jungle temple ruins, icebergs with drifting floes, a savanna with a giraffe walking past, a castle above a sea of clouds, and a moon base with Earth in the sky. Each has a day version for light themes and a matching look.
- **Everything is listed alphabetically**: backgrounds, looks and themes.
- **Minimal black backgrounds** (they stay black in light themes too): dust in a shaft of light, an eclipse, a dot grid lit by a spotlight that follows your mouse, a single wave line, sonar rings, a sparse night sky, drifting lines and small orbits. Their looks pair them with the Black and White theme.
- **The logo follows the theme**: the Dexna logo in the app and the browser-tab icon both take the theme's accent and background colours.
- **More backgrounds**: mouse ink that follows the pointer, snow, sakura petals, autumn leaves, fireflies, fireworks, and **your own video** (a short clip that loops, muted). New looks to match: Winter night, Hanami, Autumn, Summer night, Celebration and Ink.
- **Your own themes** (Help > Create Color Theme, or **New theme** in Settings): pick 15 colours, see the whole app change as you go, and save. Dexna nudges colours that would be hard to read. **Copy** a theme as text and **Import** it on another device.
- **Back and forward** (Alt+Left / Alt+Right, the arrows next to the menus, or the mouse's side buttons): retrace your jumps between files and places. On a Mac, where Option+Left moves by word, these have no keys until you set your own. **Go to Last Edit Location** takes you back to where you last typed.
- **Symbols in every file** (Ctrl+Alt+O, or `#` in Ctrl+P): jump to any function, class or variable in the project.
- **Your own keyboard shortcuts** (Help > Change Keyboard Shortcut): give any command a shortcut or change one. Dexna warns about clashes and about keys the browser keeps for itself.
- **Color swatches**: colours written in any language (`"#ff8800"`, `rgb(...)`, `hsl(...)`) get a swatch; click it for a colour picker.
- Settings is a full page with search, categories and per-setting reset.
- **Settings (JSON)** (the settings.json button, or Help > Open Settings (JSON)): edit every setting as JSON, like VS Code's settings.json, with completion of setting names and values, a description on hover, and validation before saving. Remove a line to put that setting back to its default.
- **Project settings** (Help > Open Project Settings): settings that apply to one project only and travel with it in ZIP downloads and share links: indent size and tabs, rulers, word wrap, format/trim/newline on save, run on save, hidden files, file associations and more. The settings page marks a setting the project overrides.
- **Profiles** (the status bar or Help > Profiles: Switch Profile): keep whole sets of settings and switch between them. **Presentation** (View > Toggle Presentation Profile) gives large text and no effects, for screen sharing.
- **Auto save** (Settings > Files): as you type (right away or after 1, 3 or 10 seconds), when you click away or switch windows, or only with Ctrl+S, with a dot on tabs that have unsaved edits and a warning before leaving the page.
- **Files** (Settings > Files): hide files and folders by pattern from the Explorer, search and Go to File (`*.log`, `__pycache__`, `build/**`), sort the Explorer by name or by type, file associations (open `*.mdx` as Markdown), and whether deleting asks first.
- **Protection against an accidental Ctrl+W** (Settings > Files): the browser asks "Leave site?" before the Dexna tab closes or reloads (always, or only with unsaved edits). Browsers do not let a page block Ctrl+W itself, but in full screen (View > Toggle Full Screen) Dexna takes Ctrl+W over, so it closes the editor tab like in VS Code (Chrome and Edge).
- **Inlay hints** for JavaScript and TypeScript: parameter names and inferred types shown inline, always or while holding Ctrl+Alt.
- Command palette (Ctrl+Shift+P), quick open (Ctrl+P), search and replace across files. Quick open also takes `>` for commands, `:` for a line, `@` for a symbol, `#` for a symbol in any file, `=` for a **calculator** (`=2^10`, `=sqrt(2)`, `=15% * 80`, `=0xff + 1`) and `?` for help.
- **Vim keys** (Settings > Editor): modes, motions, operators, registers, macros, `:w` to save. The mode shows in the status bar.
- **Bookmarks**: Ctrl+Alt+K marks a line, Ctrl+Alt+L / Ctrl+Alt+J jump between them across files, and the Bookmarks tab lists them. They move with your edits.
- **TODOs**: every `TODO`, `FIXME`, `HACK`, `BUG` and `NOTE` comment in the project, highlighted in the editor and listed in the TODOs tab.
- **Import File from URL** (File menu, or right-click a folder): downloads a file into the project from any address that allows it (a github.com file page is turned into its raw file); images and other binaries become binary files. **Copy as Markdown Code Block** (editor right-click menu) copies the selection, or the file, inside a fence with its language.
- **The command palette** lists the commands you used last first when nothing is typed. Two files selected in the Explorer can be compared side by side (right-click > Compare the Two Files).
- **Recent Files** (Ctrl+E): the files you opened lately, newest first. **Change Language Mode**: click the language in the status bar to show the file as another language, now or always for its kind of file. **Save Terminal Output** (the save button above the terminal): as a project file, a download, or to the clipboard.
- **References follow your files**: rename or move a file (or several, or a folder) and Dexna offers to fix what points to it: `<img src>`, `<link href>`, `<script src>`, CSS `url()` and `@import`, Markdown links and images, relative JavaScript and TypeScript imports, and Python imports. Files that moved get their own relative paths fixed too, and a reference keeps its style (`./`, no `.js`, `?query`, `#hash`). Settings > Files can do it without asking, or never.
- **Broken references** (to files that are not in the project) are underlined in HTML, CSS, Markdown and JavaScript and listed in Problems; they clear when the file appears.
- **Lock a file** (its tab's or the Explorer's right-click menu): it cannot be typed in by accident, and its tab shows a lock; programs and pulls can still change it. **Find in Folder** (right-click a folder) searches only inside it. **New File from Clipboard** (File menu, or right-click a folder) makes a file of what you copied, guessing its type (Python, JavaScript, HTML, JSON, CSS, SQL, Markdown, CSV and more).
- **Pinned tabs** (a tab's right-click menu): they move to the front, show a pin (click it to unpin), and stay open through Close Others, Close All and a middle click.
- **Reopen Closed Tab** (Alt+Shift+T, or a tab's right-click menu), **Format All Files in the Project** (Edit menu; Local History keeps the versions from before), and **Duplicate Project** (File menu; binary files included).
- **Surround With…** (Ctrl+Alt+S, Edit menu): wrap the selection in a block of the file's language, indented properly: try/except, if, for, with, def and `# %%` in Python; try/catch, if, loops and functions in JavaScript, TypeScript, Java, C#, C, C++, Go, Rust and Lua; tags in HTML; code blocks, bold, links, quotes and `<details>` in Markdown.
- **JSON: Sort Keys** (Text menu) sorts an object's keys at every level. **Add .gitignore…** and **Add License…** (File menu) use GitHub's templates; the .gitignore one suggests the template that fits the project, and the license gets the year and your GitHub name.
- **Select several files** in the Explorer: Ctrl+click (Cmd+click on a Mac) adds or removes one, Shift+click selects a range. Right-click the selection to delete it, move it into a folder or download it as a ZIP; the Delete key deletes it after one question; Escape clears it.
- **File sizes**: hover a file in the Explorer to see its size; Settings > Files can sort the Explorer by size, largest first.
- **Explorer filter**: type in the box above the files to see only those whose path matches (all words, any order), with their folders opened; Enter opens the first, Escape clears it.
- **Line endings**: the status bar shows LF or CRLF for the open file; click it to convert.
- **Text menu**: sort lines (numbers in order), remove duplicates, reverse, shuffle, change case (camelCase, snake_case, PascalCase, kebab-case, CONSTANT_CASE and more), Base64 and URL encode/decode, evaluate math in the selection, insert a UUID or a date.
- **Split editor** (Ctrl+\\): a second editor beside the first, for another file or another part of the same one. Edits show in both. Swap sides with one click; Dexna remembers the split for each project.
- **Markdown out**: **Export as HTML** saves a light, stand-alone page (its images inside, titled from the first heading); **Print or Save as PDF** opens it ready to print. Pasting a link while text is selected in Markdown makes `[text](url)`.
- **Markdown: Format Table** (Shift+Alt+T, cursor in a table) lines up the columns and keeps each column's alignment (`:--`, `:-:`, `--:`).
- **Markdown extras**: **Insert or Update Table of Contents** (Text menu) lists the headings as links with GitHub's anchors, nested by level, between `<!-- toc -->` markers so running it again updates it. The status bar shows the word count and reading time of Markdown and text files, or of the selection.
- **Preview sizes**: the size button above the web preview shows the page as a phone, tablet, laptop or desktop sees it (scaled to fit the pane), or fitted to the pane.
- **Markdown preview** (Ctrl+Shift+V): beside the editor, updated as you type and scrolled along with it. Tables, task lists, GitHub-style notes, highlighted code blocks, **math** (`$e^{i\pi}$` and `$$...$$` blocks, rendered with KaTeX) and **diagrams** (` ```mermaid ` blocks: flowcharts, sequence diagrams, class diagrams, Gantt charts and more).
- **Your own snippets** (Edit > Configure User Snippets): a prefix, a language (or all of them) and a body with tab stops (`$1`, `${1:name}`, `$0`). They show in the suggestions like built-in ones. **Save Selection as Snippet** turns selected code into one. Import and export in VS Code's snippet format.
- **Clipboard history** (Ctrl+Shift+Alt+V): the last 40 things you copied or cut, to paste again.
- **Local history** (File > Local History, or a tab's right-click menu): Dexna keeps earlier versions of every file automatically, separate from commits: when you start editing, every few minutes while you type, when you press Ctrl+S, and before a file is deleted. Compare any version with the file now and restore it, or bring back a deleted file.
- **Previews for data files** (Ctrl+Shift+V or the **Preview** button): CSV and TSV files as a table you can sort and filter, JSON as a tree you can fold (with the line and column of any mistake), and SVG files as a picture you can zoom.
- **Shell** (a tab in the bottom panel): `ls`, `cd`, `tree`, `cat`, `head`, `tail`, `wc`, `touch`, `mkdir`, `rm`, `mv`, `cp`, `echo ... > file`, `grep`, `find`, `open`, `run`, `calc` and more, on your project's files. File names in the output open in the editor; Tab completes, Up and Down bring back earlier commands, and `&&` chains them.
- **Notes** (a tab in the bottom panel): notes for each project, saved with it.
- **Focus timer** (View > Focus Timer): 25-minute Pomodoro, 50, 15, 90 or any number of minutes. The countdown sits in the status bar, keeps going if you reload, chimes at the end and offers a break.
- **Your coding activity** (View menu or Home): time spent coding today, this week and this month, your streak, a year-long heatmap and your languages. A minute counts when you type in it; nothing leaves the browser.
- **Project templates** (File > Save Project as Template): start new projects from your own setups. They appear on the Home page.
- **Run on save** (Settings > Editor, or Run > Toggle Run on Save): Ctrl+S also runs the file. **Run tests on save** (Settings > Editor) runs the project's Python tests each time you save a Python file.
- **Save code as an image** (File menu or right-click): a PNG of the selection or file in your theme's colours, to download or copy.
- **Zen mode** (Ctrl+Alt+Z, or Ctrl+K Z): just the code, centred. Esc twice leaves.
- **Regex Tester** (Edit menu): type a pattern and flags and see every match highlighted in your text (the selection, or the file), with each group and named group listed, and a live preview of a replacement (`$1`, `$<name>`). Errors in the pattern show as you type. Copy it as `/pattern/flags` or send it to the editor's Find.
- **Convert JSON to Types** (Edit menu): turns selected JSON (or a `.json` file) into TypeScript interfaces, Python dataclasses or TypedDicts, Go structs, Rust serde structs or a JSON Schema. Keys missing from some array items become optional, mixed values become unions, and nested objects get their own named types. Insert it, copy it or save it as a new file.
- **Find Unused Code and Files** (Edit menu): lists functions, classes and variables that are defined and never mentioned again anywhere in the project, and files nothing links to or imports. Click one to jump to it.
- **Align Selection** (Edit menu): lines up a character (`=`, `:`, `=>`) in a column across the selected lines, or the lines around the cursor that contain it. One undo step.
- **Numbers on hover**: hover a Unix timestamp (seconds or milliseconds) to see the date, and any hex, binary or octal literal, or a large number, to see it in every base. Turn it off in Settings (Describe numbers on hover).
- **Data Explorer** (View menu): opens a CSV, TSV, JSON or JSON Lines file as a fast table (tens of thousands of rows scroll smoothly). Click a column name to sort it and see its profile: minimum, maximum, mean, median, standard deviation and a chart of the values (or the most common values for text). Click a bar to filter to it. Each column has its own filter box (`>5`, `1..9`, `=exact`, `!not`, `/regex/`, `empty`), plus a search across all columns. The Group by tab totals, averages or counts a column per value, with bars, and the filtered rows export as CSV or JSON.
- **Live: code together in a private lobby** (the people icon under the Assistant): open a lobby and share its short code (like `K7M-2QX`), its link or a QR code. Up to 10 people join in about a second, and see each other's cursors, selections (with names) and mouse pointers in real time. Edits merge safely even when people type in the same spot at once. Everything about the project is shared: files and folders, images, breakpoints, bookmarks, packages, run settings and the linked GitHub repository with its commit state, so anyone can commit and push or pull under their own GitHub account and everyone's copy follows. Ctrl+S saves for everyone, everyone can watch each other's runs live, and there is a chat. Coloured dots in the file tree and on tabs show who is where, and you can follow someone or jump to where they are. Mouse pointers are placed by what they are over (a spot in the code, a file in the tree, the terminal), so they land in the right place even when your windows are laid out differently, and they fade when still and vanish when the mouse leaves. Hold **Alt and click** to ping a spot in your colour on everyone's screen; other people's edits glow briefly in their colour; **Live: Send Selection to the Lobby Chat** posts code with its file and line (click it to go there). Someone who is view only can **ask to edit**, and the host allows it with one click. You can hide the others' pointers or the edit glow. The host can let people edit or only watch, ask before letting anyone in, lock the lobby and remove people. Guests reconnect by themselves after a dropped connection and keep their copy of the project when the lobby closes. Connections are made by the official PeerJS library, the same one many browser games use: its free lobby server introduces the browsers, and its free relay (TURN) servers carry the connection when a network does not allow a direct one, as school networks often do. When a network blocks that lobby server, Dexna uses a backup service (ntfy.sh, plain web requests) for the same 6-character codes. On networks that block both, **Host with invite codes** needs no server at all: you send an invite code, your friend pastes it into Join and sends back a reply code. **Check my network** in the Live panel tests what your network and browser allow and says which way to use. The servers can be changed in Settings.
- **Database** (View > Open Database, or click a `.db`, `.sqlite` or `.sqlite3` file): opens a SQLite file in your project with its tables and views listed with row counts. The **Data** tab is the Data Explorer (filters, sorting, column profiles, group by, export). **Structure** shows each table's columns, keys, links to other tables, indexes and its CREATE statement. **Query** runs any SQL (Ctrl+Enter), including joins and several statements, shows the result in the same explorer, and can save it as a CSV in your project. SQL that changes data can be saved back into the file, and the whole database can be downloaded.
- **Query CSV or JSON with SQL** (View menu, and a button in the Data Explorer): turns the open CSV, TSV, JSON or JSON Lines file into a SQLite table (numbers become INTEGER or REAL columns) and opens the query editor with the first rows already shown, so you can ask questions of a spreadsheet with `GROUP BY`, `JOIN` and the rest. Save it as a database file in the project if you want to keep it.
- **Review comments** (Edit menu, Ctrl+Alt+M on a line): leave a comment on a line of code. A small marker in the gutter shows it (next to breakpoints, not instead of them) and the comment moves with the code as you edit. Click the marker to read the thread, reply, resolve or reopen it, or delete it. **Show All Review Comments** lists open and resolved ones, and a review can be copied as Markdown or saved as `review.md`, with each comment's code line quoted. In a Live lobby, comments, replies and resolving are shared with everyone.
- **Checkpoints** (File menu): save the whole project under a name ("before the refactor") and later see what has changed since: which files are modified (with a side by side Diff), new, or deleted. Restore one file, or everything (after a confirmation); restoring always saves a safety checkpoint first, so it can be undone. Checkpoints are kept in this browser apart from the project, and Settings can save one automatically after every half hour of editing.
- **Refactor** (Edit menu and the editor's right-click menu): **Extract Function** (Python) pulls the selected lines into a new function above, works out its parameters and what it gives back (a method gets `self`), and puts a call in its place; it explains when it cannot (a return in the middle, a `break` that belongs to an outer loop). **Extract Variable** pulls the selected expression into a named variable above its statement, with a version that replaces every occurrence in the function. **Generate Docstring** (Python) writes a Google or NumPy style docstring from the signature, with the types, defaults, what it returns, yields and raises, and selects the summary for you to type over. Each is one undo step.
- **Circular imports** (View > Find Circular Imports and Links): the Project Map now also shows files that depend on each other in a circle, in red, with the files named, for Python imports, scripts, pages and style sheets.
- **Regex explainer**: in the Regex Tester, "Explain this pattern" describes each part of the pattern in plain English, with groups indented, and updates as you type.
- **Voice in Live lobbies**: in the Live panel, **Join voice** opens your microphone and connects you to everyone else who is in voice, so you can talk while you code (the microphone is only on while you are in voice). Mute and unmute, change how loud the others are, and see who is in voice and who is speaking (a green ring on their avatar). People can join and leave voice at any time. Voice uses the main lobby connection and its relay servers, so it works where the lobby does.
- **Run History** (Run menu): every run's output is kept (the latest 60 per project) with how it ended and how long it took. Look back at any of them, run the file again, and **compare** the output of a run with the one before it, or with any run you mark, in a side by side diff.
- **Code Health** (View menu): ranks the functions of your Python, JavaScript and TypeScript files by complexity (decision points, length, nesting depth) and finds blocks of code that are copied in more than one place. Click a function or a location to jump to it.
- **Line History** (Edit menu, and right-click on selected lines): shows how the selected lines came to be, like `git log -L` but from your Local History, checkpoints and the current text. Each entry says when the lines changed, what they were before (in red) and after (in green), and can open the whole-file diff for that change. It follows the lines as they move when code is added or removed above them.
- **JSON Query** (Edit menu): ask questions of JSON with JSONPath, live as you type: `$.items[*].title`, `$..price` (anywhere), `$.items[?(@.price > 10 && @.stock)].title`, slices `[1:3]`, unions `[0,2]`, negative indexes and regex matches (`[?(@.name =~ /^a/i)]`). Works on the selection or the open `.json` file, with clickable starting points, an option to show the path of each result, and buttons to copy the result, save it as a file or open it as a table in the Data Explorer.
- **HTML check** (View menu): looks for accessibility and SEO problems in a page (or every page): images without alt text, form fields without labels, links and buttons with no text, heading levels that skip, duplicate ids, links to ids that do not exist, `target="_blank"` without `rel="noopener"`, a missing page title, language or viewport, and more. They are listed with a jump to the line and marked in the editor too.
- **Export Web Page as a Single HTML File** (View menu): puts a page's style sheets, scripts and images (and the images and imports its styles use) inside one HTML file that works anywhere on its own, and tells you about anything it could not put inside, such as a module that imports other files.
- **Find Unused CSS Classes and Ids** (View menu): lists the classes and ids in your style sheets that no page or script mentions, with their lines.
- **Shortcuts the browser cannot take**: two-key shortcuts like Ctrl+K Z now work anywhere in Dexna (the browser no longer gets the Ctrl+K), and the ones Chrome or a Chromebook may keep for itself have plain alternatives: Zen mode is Ctrl+Alt+Z, Keyboard Shortcuts is Ctrl+Alt+Q, and the Python console is Ctrl+Alt+C. Any shortcut can be changed in the Keyboard Shortcuts list.
- **Game engines** (Home page, under Game engines): eleven small finished games and toys to read, change and play in the preview: Phaser 3, KAPLAY, p5.js, Three.js (ES modules and an import map), PixiJS, a plain-canvas Pong with no library, a Babylon.js marble roll, a Matter.js tower to topple, a LittleJS brick breaker, an Excalibur rock dodger (ES modules) and a Tone.js step sequencer. The engines load from jsDelivr like any library in a Dexna web page.
- **Merge conflicts**: files with `<<<<<<<`, `=======` and `>>>>>>>` markers (including the three-way `|||||||` form) get colored blocks (green for current, blue for incoming) and buttons above each conflict: Accept Current Change, Accept Incoming Change, Accept Both Changes, Accept Base (three-way) and Compare Changes. The command palette has Merge Conflict: Go to Next / Previous and Accept All Current / Incoming / Both, and opening a file with conflicts tells you how many there are.
- **Git branches, merge and stash** (local Source Control): Git: Create Branch, Switch Branch, Delete Branch, Show Current Branch, Merge a Branch into This One, Abort the Merge, and Stash / Pop / Apply / Drop. Switching and merging offer to stash unsaved changes first. A merge fast-forwards when it can, otherwise it does a three-way merge per file: clean merges are committed for you with two parents, conflicts are written as markers you resolve with the conflict buttons and then commit. The status bar shows the branch name when you are not on main.
- **Tasks**: put tasks in `.vscode/tasks.json` (comments and trailing commas are fine; `.dexna/tasks.json` and `tasks.json` work too). Each task has a `label` and either a Shell `command` (use `&&` to chain) or `"type": "run"` with a `file`. `dependsOn` runs other tasks first and stops if one fails, `group` (`build` or `test`, with `isDefault`) picks what Run Build Task and Run Test Task do, and `"runOn": "save"` with an optional `watch` pattern runs a task when you save a matching file. `${file}`, `${fileBasename}`, `${fileBasenameNoExtension}`, `${fileDirname}`, `${fileExtname}` and `${workspaceFolder}` work in commands. Palette: Tasks: Run Task, Run Build Task, Run Test Task, Rerun Last Task, Configure Tasks (creates an example file). In the Shell: `tasks` and `task <label>`.
- **Run Markdown code blocks**: in a `.md` file, a code block with a language Dexna runs (```` ```python ````, ```` ```tcl ````, ```` ```rust ````...) gets **Run** and **Open as File** buttons above it. The block is saved under `snippets/` (named after the Markdown file and the line) and run there, so you can open and edit it afterwards. Markdown: Run Code Block at Cursor does the same from the palette.
- **Inline blame** (Toggle Inline Blame, in the command palette; off by default): the line your cursor is on shows, in faint text after it, when it last changed and why, taken from Local History and Checkpoints (for example "2 hours ago, Edited" or "Changed since the last saved version"). It follows the line through up to the last 40 saved versions, so it is only as detailed as the history Dexna has kept.
- **Hex viewer** (Open as Hex…, for any file or image in the project): offsets, bytes and text in 16-byte rows, paged, with go to offset (`0x1f4` or `500`) and a search for text or bytes (`de ad be ef`) that highlights the match.
- **Edit as Table** (command palette, for `.csv`, `.tsv` and `.tab` files): the file as a grid you can type into. Enter moves down, Tab moves right, arrow keys move between cells. Insert, delete, duplicate and move rows and columns, sort by a column (numbers by value), filter rows, remove duplicate rows, trim spaces, transpose, and paste a block copied from a spreadsheet. The footer shows the sum, average, minimum and maximum of the current column, undo and redo go back 100 steps, and saving writes the file back with quotes only where a cell needs them and the same separator and line endings. (The Data Explorer is for looking at data; this is for changing it.)
- **Transform Selection** (Edit menu): pick an operation for the selected text, or the whole file if nothing is selected: colours to hex, rgb or hsl, px to rem and back, SHA-256 hash, sort CSS properties, Unix timestamps to dates, wrap or unwrap lines, make slugs, extract URLs, emails or numbers, turn a list into bullets, minify or pretty-print JSON, CSV to a Markdown table. One undo step.
- **191 more transforms** in the same Transform Selection list (search by name; the best name matches come first). Case: swap, dot.case, path/case, Train-Case, alternating. Lines: indent and unindent, join and split on many separators, sort by number, last word or how often a line occurs, keep unique or repeated lines, rotate, keep every other line, comment out, wrap each line in quotes, brackets or tags, add or remove line numbers. Numbers: sum, average, min and max of the numbers in the text, thousands separators, rounding, Roman numerals, binary and octal, numbers in words, ordinals, readable sizes, h:mm:ss, temperature, distance and weight units. Dates: US, European and long formats, weekday names. Encode: Base32, Base64URL, hex bytes, character codes, \u escapes, ROT13, Morse, string escapes, MD5, SHA-384, SHA-512, CRC-32, JWT decoding, query string to JSON. Clean: invisible characters, smart quotes, non-breaking spaces, tabs and spaces, CRLF, terminal color codes, non-ASCII, emoji. Data: JSON to YAML, CSV, flat keys, camelCase or snake_case keys, lines to a JSON array, CSV to JSON, TSV, Markdown tables to CSV, .env to JSON. Code: lines to a JS array, Python list, SQL IN list or regex, remove comments, minify CSS and HTML, hex color tidying. Markdown: bold, italic, code, checklists, heading levels, bare URLs to links, Markdown to plain text. Insert: long date, time, week number, random number, color, password and id, divider line, comment box. All are plain functions of the text and run on the selection, or on the whole file.
- **Class Diagram and Call Graph** (View menu): reads your Python files and draws every class with its methods, what it inherits from and what it holds, or which function calls which. Hover to light up links, click a box to open the code, filter, focus on one function, copy as Mermaid or download as SVG.
- **Generate Tests for a Function** (Edit menu): puts the cursor in a Python function and it writes `test_` functions for it in `tests/test_<module>.py` (or next to the file): your docstring `>>>` examples become asserts, sample inputs come from type hints and defaults, and `raise` statements get a test to fill in. Running it again only adds what is missing.
- **Project Map** (View menu): every file as a dot (coloured by language, sized by length) and an arrow for each import, link, style sheet, script and image one file uses from another, Python imports included. Hover a file to light up its links, click to open it, scroll to zoom, drag to move; files linked to nothing are listed.
- **Replay File History** (File menu): plays back a file's Local History versions one after another, lighting up what each version added or changed. Drag the slider or use the arrow keys, pick the speed, and restore any version.
- **QR codes**: the Share dialog makes a QR code of the project link (and offers a short `?github=` link for projects on GitHub), to open it on a phone; **Show QR Code** does the same for any selected text or link.
- **Project statistics** (View menu): files, lines of code, comments and blank lines per language, and the largest files.
- Cursor style, relative line numbers and smooth caret animation in Settings.

### Slides, boards, macros and more

- **Keyboard macros** (Edit menu): Macro: Start or Stop Recording (Ctrl+Shift+Alt+R) records what you type, editing and selection keys (arrows, Home and End, word jumps, Backspace, Tab, moving and copying lines, Ctrl+D, comment, cut, copy and paste) and the commands you run from shortcuts, menus and the palette. A REC badge shows in the status bar while it records. Play it again (Ctrl+Shift+Alt+P), several times, or once on each selected line; each playback undoes in one step. Save a macro by name and it becomes a command, so you can give it a shortcut.
- **Markdown slides**: Markdown: Present as Slides shows the file full screen, one slide per part between `---` rules (or per `#`/`##` heading when there are none), starting at the slide under the cursor. Arrows, Space, Page Up/Down, Home and End move; O shows every slide as a grid; F toggles full screen; Esc closes. Code is coloured, and diagrams and maths render as in the preview. Export Slides as Web Page saves one HTML file that presents on its own; New Slide Deck starts one.
- **Kanban boards** in Markdown: each `## ` heading is a column and each list item a card. Open as Kanban Board shows it as a board: drag cards between and within columns, tick them done, double-click to edit, add, delete and sort cards, add, rename, move and delete columns. Every change is written back to the Markdown file, so it diffs and commits like any other file. New Kanban Board makes one.
- **Commit graph** (View menu, or Git: Show Commit Graph): every local commit with lanes for branches and merges, HEAD and branch labels, and a side panel with the message, date, parents and changed files. Click a file to see what that commit changed; arrow keys move between commits.
- **Secret scanner**: things that look like API keys, tokens, private keys or passwords (AWS, GitHub, OpenAI, Anthropic, Stripe, Slack, Google, npm, SendGrid, JWTs, passwords in URLs, `password = "..."` and secrets in `.env` files) are underlined in the editor, and Scan Project for Secrets lists them all, masked. Pushing to or publishing on GitHub, sharing a gist and sharing a project link first warn you when your files hold one. Placeholders like `changeme` or `${TOKEN}` are skipped, and `secret-scan: ignore` on a line silences it. Turn it off with "Warn about secrets" in Settings.
- **Use counts**: above each top-level function and class (JavaScript, TypeScript, Python, Lua, Go, Rust, Ruby, PHP, Kotlin, Swift, Elixir, Julia, R and shell) a label says how many times its name appears elsewhere in the project. Click it to list the places. "Use counts" in Settings turns it off.
- **Open Editors**: a list of the open tabs at the top of the Explorer, with a dot on files with unsaved changes, close buttons, Save All and Close All. Click the heading to fold it; Toggle Open Editors in the Explorer hides it.
- **Compare with Another Project** (File menu): lists the files that differ between this project and another one in your browser (changed, only here, only there), shows a diff for each, and takes the other project's version of a file in one click. Copy File from Another Project copies a single file across.

### Pixel art, tilemaps, sound effects and code tours

- **Pixel-art sprite editor** (File: Pixel Art: New Sprite, or right-click a PNG, GIF, BMP or WebP and choose **Edit as Pixel Art**): pencil, eraser, fill, line, rectangle, ellipse (outline or filled), color picker and a move tool that wraps around, with mirror drawing left-right and top-bottom, a pixel grid, zoom (+, -, Ctrl+wheel), a 32-color palette plus any color, right-click to erase and Alt-click to pick. Animations: add, copy, reorder and delete frames, onion skin shows the previous frame, and a live preview plays them at the speed you set. Flip, change the canvas size, undo and redo (Ctrl+Z, Ctrl+Y). Saves a PNG in the project (Ctrl+S); an animation is saved as a sprite sheet with the frames side by side, and a strip of square frames opens as frames again.
- **Tilemap editor** (File: Tilemap: New Map, or right-click a `.tmj` file and choose **Edit Tilemap**): paint game levels from a tileset image (any image in the project, or a starter tileset it makes for you) with a brush, eraser, fill, rectangle and tile picker; drag across the tileset to paint with a stamp of several tiles. Layers can be added, renamed, reordered, hidden and deleted, with Dim Others to see the one you paint on. Undo and redo, zoom, a grid, resizing, and Export PNG for a picture of the whole map. Maps are saved as Tiled JSON (`.tmj`), which Tiled itself and game engines such as Phaser and Excalibur load; maps made in Tiled open here too (orthogonal maps, embedded or `.tsj` tilesets, keeping object layers and flipped tiles).
- **Sound effect maker** (File: Sound Effect Maker): retro game sounds from presets (coin, jump, laser, explosion, power-up, hit, blip, random) and Mutate for small changes, then shaped with sliders for the wave (square, saw, triangle, sine, noise), envelope (attack, sustain, punch, decay), pitch (start, slide, a jump, repeat), vibrato, square width and sweep, low- and high-pass filters and volume. It shows the waveform, plays on every change (Space plays again) and saves a 16-bit WAV in the project. The settings are kept inside the WAV, so right-click it and choose **Edit Sound Effect** to change it later.
- **Code tours** (Help menu): a guided walk through a project, each step a Markdown note under a line of code with Back and Next. Code Tour: New Tour, then Add Step Here on each line you want to explain (select several lines to highlight them all); Edit, Move or Delete This Step while the tour runs. Steps without a file show over the editor, links like `[main](app.py#L8)` open that line, and steps can find their line by a `pattern`. Tours are saved in `.tours/` in the CodeTour format, so tours made in VS Code (also in `.vscode/tours/`) play here, and the other way round.

### 100 more commands (command palette)

- **Editing at the cursor**: Insert Number Sequence at Cursors (`1`, `0, 5`, `001`, `a`), Toggle Quotes (`'` `"` `` ` ``), Swap the Two Selections, Rotate Selections, Duplicate Line and Increment Its Number (`item07` becomes `item08`), Select All Matches of a Regular Expression (a cursor on each), Insert Symbol (arrows, math, Greek, currency, box drawing, keyboard keys), Insert Color (color picker), Insert Path to a Project File (relative to the current file), Insert File Header Comment, Paste as a String Literal, Copy Without Indentation, Copy Path and Line Number, Move Selection to a New File, Scroll Cursor to the Middle.
- **Looking at text**: Selection Statistics (words, characters, bytes, sentences, reading time, sum and average of the numbers), Word Frequency (pick a word to select it everywhere), Show Character Info (code point, UTF-8 bytes, HTML, JavaScript and Python escapes), Highlight Word Everywhere in up to six colours, Compare the Two Selections, Look Up Word in the Language Docs.
- **Lines**: Keep Only Lines Matching, Remove Lines Matching (text or `/regex/i`), Add Text to the Start or End of Each Line, Sort Lines by Column (numbers sort as numbers, `2 desc` for largest first), Format as a Text Table (CSV, TSV, Markdown or spaced columns drawn with box characters).
- **Debugging**: Log Selected Expression writes a debug print for the selected name on the next line, in the file's language (`print(f"{x=}")`, `console.log("x:", x)`, `dbg!(&x)` and 16 more); Remove Debug Logs takes them out again.
- **Languages**: Markdown: Toggle Checkbox, Insert Link (uses a copied URL), Insert Table, Insert Image from the Project, Insert Footnote, Next and Previous Heading. HTML: Remove Surrounding Tag, Go to Matching Tag. JavaScript: Convert require() to import, Sort Import Statements. Python: Put Script Code under `if __name__ == "__main__"`.
- **Tabs**: Next and Previous Editor Tab (Ctrl+Alt+PageDown / PageUp), Move Tab Left and Right, Sort Tabs by Name, Pin or Unpin, Close Other Editors, Close All, Close to the Right, Close Saved Editors (keeps the ones with unsaved edits). Pinned tabs are never closed by these.
- **Files**: Revert File and Show Unsaved Changes (with auto save off), Copy Path, Copy File Name, Reveal in Explorer, Collapse All Folders, Rename, Duplicate, Delete, New File in This File's Folder, File Info (size, lines, indentation, line endings, trailing spaces).
- **Whole project**: Copy File Tree as Text, Copy Project as One Markdown Document, Find Duplicate Files, Find Empty Files, Find Long Lines, Find Broken Links in Markdown Files, Trim Trailing Whitespace / Add Missing Final Newlines / Convert Tab Indentation to Spaces / Convert to LF in All Files (each asks first and lists the files), Rename Files with a Pattern (regex with `$1`, shows every rename first and refuses clashes), Add README.md made from the project, Add .editorconfig made from your settings.
- **Quick toggles**: line numbers, relative line numbers, whitespace, sticky scroll, breadcrumbs, the tab bar, centered layout, maximized panel, bracket colours, indentation guides, folding, ligatures, cursor style, format on save, auto save, suggestions while typing, auto closing brackets, inlay hints.
- **Developer references**: Explain Cron Schedule (in words, with the next five run times), HTTP Status Codes, ASCII Table, Insert a Common Regular Expression (email, URL, IP, dates, UUID, semver and 20 more), Insert Sample Data (made-up people as CSV, JSON, SQL, Python or JavaScript), Copy Terminal Output.

## Source Control

A local history for every project, like a small Git with no setup: open **Source Control** (Ctrl+Shift+G).

- **Changes** lists every file added, changed or deleted since the last commit, with line counts. Click one to see a side-by-side (or inline) **diff**; untick files to leave them out of a commit.
- **Commit** saves a snapshot of the whole project. Leave the message empty and Dexna writes one ("Update main.py").
- **History**: see what any commit changed, compare it with your files now, **restore** a version, or undo the last commit.
- **Change markers** next to the line numbers show added (green), changed (blue) and deleted (red) lines. Click one to open the diff.
- **Patches** (File menu, or the command palette): **Create Patch of Your Changes** writes everything changed since the last commit as a unified diff (the format `git diff` makes) to download, copy or open; **Apply Patch** takes one from a file, the clipboard or the open file (Git's own diffs work too), finds hunks that have moved a little, and says which files it does not fit.
- **File History** and **Compare with Last Commit** on a tab's right-click menu. **Compare Active File With...** compares two files, or a file with the clipboard.

Commits are stored in this browser (IndexedDB), next to the projects.

## Toolbox

Developer tools in the sidebar, all running in the browser:

| Tool | What it does |
| --- | --- |
| Regex tester | Live matches, capture groups (numbered and named) and replace. Runs in a worker and stops after a second, so a runaway pattern cannot freeze the page |
| JSON | Validate (with line and column), format, minify, sort keys, generate TypeScript interfaces |
| Encode / decode | Base64, Base64 URL, URL, HTML entities, hex, binary and Unicode escapes, both directions |
| Hash | MD5, SHA-1, SHA-256, SHA-384, SHA-512 and CRC-32 |
| UUIDs and passwords | UUID v4 and v7, passwords with a strength meter, random numbers |
| Timestamps | Unix seconds or milliseconds to dates in UTC and your time zone, and back |
| Colors | Any CSS color to hex, RGB and HSL, WCAG contrast, tints and shades |
| Number bases | Decimal, hex, octal and binary of any size |
| JWT decoder | Header, claims, and when it expires (decoded only, never sent anywhere) |
| Text | Counts, case conversion, line tools, lorem ipsum |
| Compare text | Paste two versions and see the diff |

Every result has Copy and Insert (into the editor at the cursor).

## Running code

- Python runs in a background worker, so the UI never freezes. `input()`, a working **Stop** button and a kernel restart all work.
- **Debugger** (Python): breakpoints, step over/into/out, call stack, locals and globals, watch expressions and a debug console. **Conditional breakpoints** stop only when an expression is true (`i == 50`), and **logpoints** print a message instead of stopping, with `{expressions}` filled in like an f-string (`i is {i}`); right-click the breakpoint margin, or use Debug: Add Conditional Breakpoint / Add Logpoint. They show as a ring and a blue diamond, and move with their lines as you edit.
- Interactive Python console that shares your program's variables, a variable explorer, and `# %%` cells with "Run Cell" lenses.
- matplotlib figures show inline and in a Plots tab. Files your program creates appear in the Explorer.
- **Jupyter notebooks** (File > New Jupyter Notebook, or open any `.ipynb`): **Notebook: Export as Python Script** writes the notebook as a `.py` file with `# %%` cell markers (Markdown cells become comments), so it still runs cell by cell. code and Markdown cells, Shift+Enter runs a cell and moves on, Ctrl+Enter runs it, Alt+Enter runs it and adds one below. Outputs appear under each cell: printed text, errors, matplotlib figures, and pandas tables as real tables (`display()` works too). Run all stops at the first error, as in Jupyter; Restart and run all starts from a clean slate. Cells share variables with the Python console. `input()` asks inside the cell. Notebooks are saved in the standard format, outputs included, so they open in Jupyter, VS Code and GitHub; **Open as text** shows the JSON.
- **REST client** (File > New HTTP Request File, or any `.http` / `.rest` file): requests separated by `###`, with headers and a body, variables (`@base = https://...`, used as `{{base}}`) and `{{$guid}}`, `{{$timestamp}}`, `{{$randomInt 1 100}}`. Click **Send request** above a request (or Ctrl+Alt+R) and the Response tab shows the status, time, size, headers and the body, with JSON formatted and coloured, to copy or save. Requests go straight from your browser, so an API has to allow requests from web pages (CORS); Dexna explains when one does not.
- **Error Lens** (Settings > Editor, or View > Toggle Error Lens): each problem's message at the end of its line, for errors only or errors and warnings.
- **curses** works: `import curses` (and `curses.wrapper`, windows, subwindows, pads, colours and attributes, line drawing, `getch`/`getkey`/`get_wch`/`getstr` with `nodelay`, `timeout` and `halfdelay`, `curses.textpad`, `curses.panel` and `curses.ascii`). The program's screen appears over the terminal and takes the keyboard; Shift+F5 still stops it, and the terminal comes back when the program ends, even if it crashes.
- **Tests** (the Tests tab, or Run > Run All Tests, Ctrl+Shift+;): finds tests in `test_*.py` and `*_test.py` files: functions named `test_...` with plain `assert`, `Test...` classes, and `unittest.TestCase` classes. Run all of them, one file, one test, or only the ones that failed. Each test gets a check or a cross next to it in the editor, and a failure shows the failing line, the message and the values of the names on that line (`total  0.30000000000000004`). No need to install pytest; tests that need pytest fixtures are skipped with a note.
- **Time Travel** (Run > Run with Time Travel): records a Python run (the first 5,000 steps) and opens it in a viewer you can scrub through in both directions. At every step it shows the line, the variables of that call with what just changed lit, the call stack and the output printed so far. Click a variable to see how its value changed over the whole call as a chart. Step with the arrow keys, step over or out of calls, or play it back. A run that crashes is recorded up to the error.
- **Inline Values** (Run > Run with Inline Values): runs a Python file and writes the last value of each assignment at the end of its line, with how many times the line ran (`total = 10   (ran 5 times)`). Editing a file clears its values; Run > Clear Inline Values removes them all.
- **Run to Cursor** (Run menu, Ctrl+F10): runs under the debugger and stops on the line your cursor is on. While paused, it runs on to the new cursor line.
- **Coverage** (Run > Run with Coverage): marks every line that ran in green and every line that did not in red, and prints the percentage for each file. Run > Clear Coverage removes the marks.
- **Profiler** (Run > Run with Profiler): a table of every function with its calls, own time and total time, sortable, with only your code or everything. Click a row to jump to the function.
- **Run settings** (Run > Run Settings): command-line arguments (`sys.argv`), environment variables (`os.environ`) and answers for `input()`, typed in the dialog or read from a file in the project. They are saved per file with the project; the prepared answers show in the terminal as if typed, and after them `input()` asks as usual.
- Terminal with ANSI colours and clickable tracebacks. **Ctrl+F** in the terminal, Python console or shell finds text in the output, highlights every match, and steps through them with Enter and Shift+Enter. Runtime errors are highlighted in the editor.

## Packages

- **Python**: install and uninstall from Pyodide's package set or PyPI in the Packages view. A **requirements.txt** in the project is read too: its packages (with their version pins) join the project's and install like any other, when the project opens and whenever the file changes (options lines, URLs and comments are skipped). **Python: Install Packages from requirements.txt** does it on demand. **Python: Write requirements.txt** writes one from the project's packages, with the versions installed now. Missing imports install automatically when you run.
- **JavaScript and TypeScript**: import any npm package by name (`import dayjs from "dayjs"`). It loads from esm.sh, and the Packages view can search npm and pin versions.
- **Lua**: 17 popular libraries (json, inspect, middleclass, classic, lume, luafun, serpent, tween, flux, semver, memoize, argparse, log, Moses, 30log, stateful, ansicolors). **Add** downloads the library's single `.lua` file into your project, pinned to an exact version, so `require("json")` just works; **Example** creates a file that shows how to use it.
- **Web pages**: 28 popular libraries (Chart.js, D3, three.js, p5.js, Phaser, Kaboom, PixiJS, Matter.js, GSAP, Bootstrap, Pico CSS, Font Awesome, Alpine.js, Leaflet, Tone.js and more), or search the thousands on **cdnjs**. Adding one puts its `<script>` or `<link>` tag into your page; library stylesheets go before your own, so your CSS still wins. The view lists the libraries a page loads, with a button to remove each.
- **SQL**: SQLite has everything built in, so instead there are **sample databases** to practise on: an online shop, a school, a company with a management tree, well-known films, and countries. Each is a `.sql` file that creates and fills the tables and ends with example queries.
- **Online languages** get only the file you run, with their standard library.

## Projects

Multiple projects, upload files or import a ZIP, **open a GitHub repository** (File > Open GitHub Repository, or the Home page: `owner/name`, a github.com link, or a link to one folder; all of its files are copied into a new project, images and other binary files included; a link like `…/dexna/?github=owner/name` asks and then opens it), download a project as a ZIP, and **share links** that pack the whole project into the URL (nothing is uploaded). Everything autosaves to your browser's local storage, and Source Control keeps as many committed versions as you like.

## GitHub

Source Control has a **GitHub** section, and every action is also in the command palette (`GitHub: ...`).

- **Sign in** with a personal access token: Dexna explains how to make one (a fine-grained token with Contents: Read and write on the repositories you choose). There is no Dexna server: the browser talks to GitHub directly, and the token is kept in this browser only, never in exported settings, profiles or share links.
- **Open** from a list of your repositories (most recently pushed first; type to filter by name, description or language), or type `owner/name`, paste a link, or type a username to list that person's or organization's public repositories. Private repositories work when signed in. A project opened from a branch stays linked to it.
- **Pull** brings in what changed on GitHub. Files you changed here are never overwritten: if a file changed on both sides, your version is kept and Dexna says which files; pushing then replaces GitHub's version.
- **Commit and Push** sends your changes (edited, new and deleted files, images included) as one commit. Write the message in the GitHub section: a summary and an optional description (left empty, the summary Dexna suggests is used); Ctrl+Enter sends it. If GitHub has newer commits, Dexna asks you to pull first. (The **Commit** button further down is separate: it only saves a snapshot in this browser.)
- **What you changed**: the box lists every file changed since the last pull or push (M, A or D). Click one to see it beside GitHub's version, with **Take GitHub's version** to undo your change. When GitHub has newer commits on the branch, the box says so, with a link to pull them; the refresh button checks again.
- **Branch in the status bar**: a linked project shows its GitHub branch there; click it to switch or create one.
- **Publish a website** (the **Publish website…** button, or GitHub: Publish Website): for a project with an `index.html` at the top or in `docs/`, Dexna pushes your changes, turns on GitHub Pages and waits for it to build; the box then links to the live site.
- **Workflows** (GitHub: Add a Workflow): ready-made GitHub Actions for Python tests (pytest), Python lint (Ruff), Node tests and deploying a static site to Pages; the ones that fit the project come first. After you push, the box shows whether they passed.
- **Forks**: pushing to someone else's repository offers to fork it: Dexna makes your copy on GitHub, links the project to it (your edits stay), pushes there, and **Pull request to owner/repo…** offers your changes to the original. Also GitHub: Fork This Repository.
- **Branches**: click the branch name to switch to another branch or create a new one. Switching works like a checkout: files you have not changed follow the branch, and your own edits stay.
- **Pull requests**: on a branch, **Pull request into main…** opens one (title, description, the branch to merge into, draft or not); the box then links to it and shows whether it is open, merged or closed.
- **What is happening on GitHub**: the box shows the latest GitHub Actions run for the branch (passed, failed or running) and the branch's recent commits, each a link.
- **Compare** files that changed both here and on GitHub: after a pull keeps your version, the box lists them; Compare shows GitHub's version beside yours, with **Use GitHub's version** or **Keep mine**.
- **Links**: GitHub: Open This File on GitHub, and Copy Link to These Lines (the selected lines, as `#L3-L5`).
- **Issues**: the **Issues** button lists the repository's open issues (type to filter by title, label or author; pick one to open it) and creates new ones, with labels. **GitHub: Create Issue from Selection** starts an issue from the selected code: the title from its comment (a `TODO:` loses its prefix), and the description links to those lines on GitHub and quotes the code.
- **Open a gist** (File > Open GitHub Gist, a gist link pasted into Open GitHub Repository, or a `?gist=ID` link): its files open as a new project.
- **Settings Sync** (Settings > Data and privacy, or the command palette): **Upload** keeps your settings, themes, shortcuts, snippets and templates in a secret gist on your GitHub account; **Download** on another device (signed in to the same account) finds it and applies it. Your projects are not touched.
- **Gists**: GitHub: Share as Gist shares any of your open files as a public or secret gist, and copies its link.
- **Publish** creates a new repository from any project, like GitHub's own form: the owner (you or one of your organizations), name, description, public or private, a README (written right there, or the project's own), a `.gitignore` template (one that fits the project's languages is suggested) and a license. Dexna then pushes the project to it and links the two.

## Images and other binary files

**Paste an image** (a screenshot, say) into any file and Dexna saves it in an `images` folder next to that file and inserts a reference to it. **Drag a file from the Explorer into the editor** to insert a reference that fits the file you are editing, with a relative path: `![name](path)` in Markdown, `<img>`, `<link>`, `<script>`, `<audio>` or `<video>` in HTML, `url(...)` or a whole `@font-face` in CSS, a path string in Python and JavaScript. The same is on the Explorer's right-click menu (**Insert Reference**), with **Copy as Data URL** for binary files. The Markdown preview shows the project's images. **Resize or Convert Image** (right-click an image): a new width and height (proportions kept if you like), PNG, JPEG or WebP with a quality setting, a live preview with the new size in bytes, saved as a new file or in place. Right-click a folder for **Download Folder as ZIP**.

Projects hold images, fonts, audio, video and any other binary file next to the code: from uploads (several at once, or dragged in), ZIP files and GitHub. Their bytes are kept in the browser's IndexedDB. Click one in the Explorer to view it (images with their size, audio and video with a player, fonts with a sample). They can be renamed, moved, deleted and downloaded like any file, and go into Download Project as ZIP. The **web preview** loads them wherever the page refers to them: `<img>`, `srcset`, `<audio>`, `<video>`, icons, CSS `url(...)` (fonts too), and at run time `fetch`, `XMLHttpRequest`, `img.src`, `new Audio(...)` and HTML added with `innerHTML`; `fetch("data.json")` works for the project's text files as well. **Python** can open them (`open("photo.png", "rb")`), and binary files a program writes (a saved plot, an image) join the project.

## Works offline and installs as an app

After you have opened Dexna once, it works without a connection: its own files, the editor and every language runtime you have used are kept by the browser, and an **Offline** note appears in the status bar when the connection drops. Online languages, installing packages and GitHub still need a connection. Dexna's own files always come fresh from the network when you are online, so updates arrive at once. **Help > Install Dexna as an App** installs it where the browser allows (Chrome and Edge; Safari has Add to Dock). **Help > Offline Storage** shows what is kept or clears it; your projects and settings are not touched.

## Keyboard shortcuts

**Help > Keyboard Shortcuts** has a searchable list of all of them. The ones you will use most (Ctrl is Cmd on a Mac):

| Action | Shortcut |
| --- | --- |
| Run file | F5 or Ctrl+Enter |
| Debug (Python) | F6 |
| Stop | Shift+F5 |
| Run selection or cell in the console (Python) | Ctrl+Shift+Enter |
| Command palette | Ctrl+Shift+P or F1 |
| Go to file | Ctrl+P |
| Suggestions / parameter hints | Ctrl+Space / Ctrl+Shift+Space |
| Format document | Shift+Alt+F |
| Go to definition / rename | F12 / F2 |
| Toggle comment | Ctrl+/ |
| Move line | Alt+Up / Alt+Down |
| Select next occurrence | Ctrl+D |
| Settings | Ctrl+, |
| Source Control | Ctrl+Shift+G |
| Split editor | Ctrl+\\ |
| Go back / forward | Alt+Left / Alt+Right |
| Go to symbol in any file | Ctrl+Alt+O |
| Paste from clipboard history | Ctrl+Shift+Alt+V |
| Markdown preview | Ctrl+Shift+V |
| Toggle bookmark / next / previous | Ctrl+Alt+K / Ctrl+Alt+L / Ctrl+Alt+J |
| Zen mode | Ctrl+Alt+Z (or Ctrl+K Z) |
| Reopen closed tab | Alt+Shift+T |
| Recent files | Ctrl+E |
| Surround with | Ctrl+Alt+S |

## How it works

| Piece | Role |
| --- | --- |
| `index.html`, `css/`, `js/app.js` | The IDE shell and all UI |
| `js/themes.js` | The 73 themes. UI, editor and terminal colours are derived from a small palette each, with contrast adjustments |
| `js/pyworker.js`, `py/kernel.py`, `py/lsp.py` | Pyodide in a Web Worker, as the Python **kernel** (your code, debugger) and the Python **language server** (jedi, pyflakes, black, isort) |
| `js/runner.js` | A worker that runs JavaScript, TypeScript (compiled by the editor), Lua and SQL |
| `js/langtools.js`, `js/langdata.js` | Completion, hover, signatures, formatting and outlines for every language except Python |
| `js/langmodes.js` | Syntax colours, comment toggling, keyword completion and snippets for the languages Monaco has no full support for, and Emmet for HTML and CSS |
| `js/starters.js` | The preset each new project starts with |
| `js/awk.js`, `js/tcl.js`, `js/bc.js`, `js/befunge.js` | The built-in AWK, Tcl, bc and Befunge-93 interpreters |
| `js/jq.js` | The built-in jq interpreter |
| `js/m6502.js` | The 6502 assembler, the emulated CPU and the machine page it runs on in the preview |
| `js/inkstory.js` | The page that plays Ink stories with inkjs |
| `js/wat.js` | Compiles WebAssembly text with wabt and runs it with the `env`, `console` and WASI imports |
| `js/sprite.js` | The pixel-art sprite editor (drawing tools, frames, PNG sprite sheets) |
| `js/tilemap.js` | The tilemap editor (Tiled JSON maps, layers, tileset stamps) |
| `js/modalask.js` | The small question box the editors show inside their own window |
| `js/shader.js` | The GLSL shader playground page and its error parsing |
| `js/mips.js` | The MIPS assembler and simulator |
| `js/sfx.js` | The sound effect maker: the synthesizer, presets and WAV files |
| `js/tours.js` | Code tours in the CodeTour format |
| `js/tasks.js` | The task runner (`tasks.json`) |
| `js/editkit.js`, `js/workkit.js`, `js/devkit.js` | Editing commands at the cursor, tab, file and project commands with the quick toggles, and the developer references and generators |
| `js/macros.js`, `js/slides.js`, `js/kanban.js` | Keyboard macros, Markdown slide decks, and Kanban boards kept in Markdown |
| `js/graph.js`, `js/secrets.js`, `js/uses.js`, `js/compare.js`, `js/openeditors.js` | The commit graph, the secret scanner, use counts above definitions, comparing projects, and the Open Editors list |
| `js/branches.js` | Git branches, three-way merge and stash on top of local Source Control |
| `js/extras.js` | The diff viewer, change markers, bookmarks, TODOs, text commands, code images, Zen mode, Vim keys, the calculator, statistics and the Markdown preview |
| `js/plus.js` | The shell, CSV / JSON / SVG previews, the focus timer, coding activity, templates and notes |
| `js/prefs.js` | Settings as JSON, project settings, profiles, and the patterns for hidden files and file associations |
| `js/transforms2.js` | The extra text transforms listed under Transform Selection |
| `js/look.js` | Looks, animated backgrounds, your background image, fonts, corners and cursor effects |
| `js/scenes.js` | The landscape backgrounds (forest, mountains, lake, sunset, city, underwater and the rest) |
| `js/scenes2.js` | More landscapes (waterfall, winter cabin, volcano, northern lights, lighthouse, campfire and the rest) |
| `js/cozy.js` | Cozy and retro backgrounds (rainy window, snowy window, fireplace, neon signs, anime sky, outrun, pixel art) |
| `js/flow.js` | Glossy ribbon backgrounds (holographic, liquid glass, chrome, satin, prism) |
| `js/flow2.js` | Liquid marble, glass orbs, layered waves and the pixel-art backgrounds |
| `js/minimal.js` | Minimal black backgrounds (dust, eclipse, dot grid, wave line, sonar, night, drift lines, orbits) |
| `js/calm.js` | Calm backgrounds (graph paper, paper, vignette, clock, moon phase, zen garden, breathe, blueprint, terrazzo) |
| `js/devtools.js` | The Tests and Profile tabs, coverage marks and run settings (the kernel side is in `py/kernel.py`) |
| `js/cursesview.js`, `py/curses/` | The screen for Python curses programs, and Dexna's curses module |
| `js/notebook.js` | Jupyter notebooks: cells, outputs and the nbformat file |
| `js/pro.js` | Error Lens and the REST client (.http files) |
| `js/more.js` | Back and forward, symbols across the project, your own shortcuts and themes, colour swatches |
| `js/power.js` | The split editor, your snippets, clipboard history, local history and run on save |
| `js/scm.js`, `js/diff.js` | Source Control (commits in IndexedDB) and the line diff (Myers' algorithm) behind it |
| `js/toolbox.js` | The Toolbox |
| `js/markdown.js` | The Markdown renderer for the preview (math and diagrams are drawn by KaTeX and Mermaid, loaded only when a file uses them) |
| `js/assistant.js`, `js/ai-worker.js` | The Assistant: the chat panel, and the worker that runs the model with WebLLM on WebGPU |
| `js/online.js`, `js/wrap.js` | The online runners, and the logic that adds a missing `Main` and maps compiler errors back to your lines |
| `coi-serviceworker.js` | Adds the COOP/COEP headers GitHub Pages cannot send, enabling `SharedArrayBuffer` (needed for `input()`, interrupts and the debugger) |

The first visit reloads once while the service worker installs. Pyodide, Monaco, Emmet and the other runtimes load from the jsDelivr CDN.

## Run locally

Any static file server works:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 (it needs an internet connection for the runtimes).

## Deploying to GitHub Pages

The included workflow (`.github/workflows/pages.yml`) publishes the site on every push to `main`. In the repository settings, set **Pages > Source** to **GitHub Actions**.

## Credits

Monaco, Pyodide, jedi, pyflakes, black, isort, wasmoon, SQLite, StyLua, sql-formatter, clang-format, gofmt, luaparse, Emmet (emmet-monaco-es), monaco-vim, the CoffeeScript compiler, Babel (standalone), inkjs, wabt (the WebAssembly Binary Toolkit), WebLLM with Qwen2.5-Coder, IBM Plex Sans and JetBrains Mono (both under the SIL Open Font License). Online runs use Judge0 CE, Compiler Explorer and Wandbox.
