# Field Guide Design System: Reference

A neo-brutalist-lite, paper-and-ink style for mobile-first guides, dashboards and tools: warm off-white paper, 1.5px ink outlines, hard offset shadows, and one color per meaning. This guide holds the exact tokens, type scale, components and a starter page so a new app or site can reuse the look without re-deriving it.

## 1. Design principles

- **Paper and ink.** A warm off-white page (`#F9F8F3`), white cards on top, and near-black (`#15171B`) for text, borders and dark callouts. No gradients except the highlighter underline.
- **Outlines over blur.** Every card has a 1.5px solid ink border. Depth comes from hard, blur-free offset shadows such as `6px 6px 0 var(--green)`, never soft drop shadows.
- **One color, one meaning.** Green means free, good or Option A. Indigo means Option B. Red means safety rules or errors. Amber means be careful. Pick your own meanings for a new app, then never reuse a color for a second job.
- **Mono for metadata, serif for one word.** JetBrains Mono carries labels, tags, numbers and code. One italic serif word per heading adds the editorial accent.
- **Single narrow column.** `max-width: 680px`, 40px between sections, built for phones first and fine on desktop.
- **Show, don't describe.** Use drawn flows, counters, mock screens and numbered nodes instead of paragraphs wherever the content has a shape.

## 2. Design tokens

Paste this `:root` block first. Rename the color variables to fit your app's meanings, but keep the structure.

```css
:root {
  /* surfaces */
  --paper: #F9F8F3;      /* page background */
  --card:  #FFFFFF;      /* cards, inputs */
  --ink:   #15171B;      /* text, borders, dark blocks */
  --mute:  #666A72;      /* secondary text */
  --line:  #E5E2D8;      /* hairlines, table rows */

  /* semantic colors: each has a solid and a soft tint */
  --green:  #0E8A5A;  --green-soft:  #D8F2E5;   /* primary / good / Option A */
  --indigo: #4A47D6;  --indigo-soft: #E4E3FF;   /* secondary / Option B */
  --red:    #D9362B;  --red-soft:    #FFE6E2;   /* rules / errors */
  --amber:  #FFF0D3;  --amber-ink:   #8A5600;   /* caution (bg + text) */

  /* type */
  --head:  "Archivo", "Helvetica Neue", system-ui, sans-serif;
  --body:  "Figtree", system-ui, -apple-system, "Segoe UI", sans-serif;
  --serif: "Instrument Serif", Georgia, serif;
  --mono:  "JetBrains Mono", ui-monospace, Menlo, monospace;

  color-scheme: light;
}
```

| Token | Value | Use |
| --- | --- | --- |
| Border | `1.5px solid var(--ink)` | All boxes, tags, inputs |
| Radius, card | 14px | `.box`, code blocks |
| Radius, small | 10px to 12px | Rows, callouts, jump links |
| Radius, pill | 99px | Tags, buttons, status chips |
| Offset shadow | `6px 6px 0 <color>` | Hero card; use `5px` on picker cards |
| Page width | 680px max, 16px side padding | `.wrap` |
| Section gap | 40px | Grid gap between sections |
| Inner gap | 16px section, 10px lists | Grid gaps inside |

## 3. Typography

Load four Google Fonts families in the `<head>`:

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;800;900&family=Figtree:wght@400;500;600;700&family=Instrument+Serif:ital@1&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
```

| Role | Font | Weight | Size | Notes |
| --- | --- | --- | --- | --- |
| H1 | Archivo | 900 | `clamp(38px, 10.5vw, 58px)` | line-height 1.0, tracking -0.035em, `text-wrap: balance` |
| H2 | Archivo | 900 | `clamp(26px, 7vw, 34px)` | line-height 1.08, same tracking |
| H3 | Archivo | 800 | 19px | tracking -0.01em |
| Body | Figtree | 400 to 700 | 16.5px | line-height 1.58 |
| Lede | Figtree | 400 | 17.5px | first paragraph under H1 |
| Small | Figtree | 400 | 13.5px | `--mute` color |
| Tag, label, caption | JetBrains Mono | 600 | 11 to 12px | uppercase, letter-spacing .08 to .1em |
| Code | JetBrains Mono | 400 to 500 | 13px | line-height 1.6 |

**The signature heading:** put the key phrase in `<i>` so it renders in Instrument Serif italic with a green highlighter band under the lower third.

```css
h1, h2 { font-family: var(--head); font-weight: 900; letter-spacing: -.035em; margin: 0; text-wrap: balance; }
h1 { font-size: clamp(38px, 10.5vw, 58px); line-height: 1.0; }
h2 { font-size: clamp(26px, 7vw, 34px); line-height: 1.08; }
h1 i, h2 i {
  font-family: var(--serif); font-weight: 400; font-style: italic; letter-spacing: 0;
  background: linear-gradient(transparent 68%, var(--green-soft) 68%);
  padding: 0 2px;
}
```

```html
<h1>Ship your data pipeline. <i>No more manual runs.</i></h1>
```

Rule of thumb: one `<i>` per heading, two to five words, at the end of the heading.

## 4. Base styles

```css
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
body { margin: 0; background: var(--paper); color: var(--ink); font-family: var(--body); font-size: 16.5px; line-height: 1.58; }
a { color: var(--green); font-weight: 600; }
b, strong { font-weight: 700; }
p { margin: 0; }
hr { border: 0; border-top: 1.5px solid var(--line); margin: 0; }
code { font-family: var(--mono); font-size: .86em; background: var(--green-soft); border-radius: 5px; padding: 1px 5px; overflow-wrap: anywhere; }

.wrap { max-width: 680px; margin: 0 auto; padding: 22px 16px 48px; display: grid; gap: 40px; }
section, header { display: grid; gap: 16px; }
.box { background: var(--card); border: 1.5px solid var(--ink); border-radius: 14px; }
.mute { color: var(--mute); }
.small { font-size: 13.5px; color: var(--mute); }
.lede { font-size: 17.5px; }

/* keyboard focus: always visible */
:is(a, button, summary):focus-visible { outline: 3px solid var(--green); outline-offset: 2px; }
```

## 5. Components

Each component below lists the markup and the CSS. Use `.g`, `.i`, `.r` modifiers (green, indigo, red) to switch tints.

### Tag (pill label)

```html
<span class="tag g">Free guide</span>
```

```css
.tag { justify-self: start; font-family: var(--mono); font-size: 12px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; border: 1.5px solid var(--ink); border-radius: 99px; padding: 4px 12px; background: var(--card); }
.tag.g { background: var(--green-soft); } .tag.i { background: var(--indigo-soft); } .tag.r { background: var(--red-soft); }
```

Place one tag above every `<h2>` as a section eyebrow ("How it works", "Pick one", "Keep ready").

### Hero card with offset shadow

```html
<aside class="box help">
  <div class="help-top">
    <div class="mono-av">P</div>
    <div><h3>Stuck on a step?</h3><span class="small-mono">Name · Team</span></div>
  </div>
  <p>Reply with the step number and a screenshot.</p>
</aside>
```

```css
.help { padding: 16px; display: grid; gap: 10px; box-shadow: 6px 6px 0 var(--green); }
.help-top { display: grid; grid-template-columns: 46px 1fr; gap: 12px; align-items: center; }
.mono-av { width: 46px; height: 46px; border-radius: 50%; background: var(--green); color: #fff; display: grid; place-items: center; font-family: var(--head); font-weight: 900; font-size: 19px; border: 1.5px solid var(--ink); }
.small-mono { font-family: var(--mono); font-size: 11.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--mute); }
```

### Equation counter (big numbers)

```html
<div class="count">
  <div class="box a"><b>10.1B</b><span>Source A / month</span></div><span class="op">+</span>
  <div class="box b"><b>1.6B</b><span>Source B / month</span></div><span class="op">=</span>
  <div class="box t"><b>₹0</b><span>total cost</span></div>
</div>
```

```css
.count { display: grid; grid-template-columns: 1fr auto 1fr auto 1fr; align-items: center; gap: 8px; }
.count .box { padding: 12px 6px; text-align: center; }
.count .box b { display: block; font-family: var(--head); font-weight: 900; font-size: 30px; line-height: 1; font-variant-numeric: tabular-nums; }
.count .box span { font-size: 12.5px; color: var(--mute); line-height: 1.25; display: block; margin-top: 4px; }
.count .op { font-family: var(--head); font-weight: 900; font-size: 22px; }
.count .a b { color: var(--green); } .count .b b { color: var(--indigo); }
.count .t { background: var(--ink); color: #fff; } .count .t span { color: #C6C9D0; }
```

### Fact grid

```html
<div class="facts"><div class="box fact"><span>Time</span><b>20 to 30 minutes</b></div> …</div>
```

```css
.facts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.fact { padding: 10px 12px; display: grid; gap: 2px; }
.fact span { font-family: var(--mono); font-size: 11.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--mute); }
.fact b { font-weight: 600; font-size: 15px; line-height: 1.35; }
```

### Dark "truth" callout

Use it for honest caveats. Highlights inside use mint `#8FE3B8`.

```css
.truth { background: var(--ink); color: #ECEEF2; border-radius: 16px; padding: 18px; display: grid; gap: 10px; }
.truth h3 { color: #fff; }
.truth ul { margin: 0; padding-left: 20px; display: grid; gap: 7px; font-size: 15.5px; }
.truth b { color: #8FE3B8; }
```

### Flow diagram (numbered nodes + arrows)

```html
<div class="flow">
  <div class="box node"><span class="n">1</span><div><b>You type a command</b><small>same tool, same flow</small></div></div>
  <div class="arrow" aria-hidden="true"></div>
  <div class="box node dark"><span class="n">2</span><div><b>Gateway decides</b><small>automatic fallback</small></div></div>
</div>
```

```css
.flow { display: grid; }
.node { display: grid; grid-template-columns: 34px 1fr; gap: 12px; align-items: center; padding: 11px 14px; }
.node .n { width: 30px; height: 30px; border-radius: 50%; border: 1.5px solid var(--ink); display: grid; place-items: center; font-family: var(--mono); font-weight: 600; font-size: 13px; background: var(--card); }
.node b { display: block; font-size: 16px; }
.node small { font-family: var(--mono); font-size: 12px; color: var(--mute); }
.node.dark { background: var(--ink); color: #fff; } .node.dark small { color: #BFC2CA; }
.node.dark .n { background: var(--green); color: #fff; border-color: #fff; }
.node.soft { background: var(--green-soft); }
.arrow { justify-self: center; width: 1.5px; height: 16px; background: var(--ink); position: relative; }
.arrow::after { content: ""; position: absolute; left: -4px; bottom: -2px; border: 4.75px solid transparent; border-top: 6px solid var(--ink); border-bottom: 0; }
```

### Two-option picker

```css
.pick { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pick a { display: grid; gap: 6px; padding: 14px; text-decoration: none; color: var(--ink); align-content: start; }
.pick a.a { box-shadow: 5px 5px 0 var(--green); }
.pick a.b { box-shadow: 5px 5px 0 var(--indigo); }
.pick strong { font-family: var(--head); font-weight: 900; font-size: 22px; letter-spacing: -.02em; }
.pick ul { margin: 0; padding-left: 18px; font-size: 14px; display: grid; gap: 3px; color: #3C3F46; }
```

### Link rows (repo or resource list)

```css
.repo { display: grid; grid-template-columns: 34px 1fr auto; gap: 12px; align-items: start; padding: 12px 14px; text-decoration: none; color: var(--ink); font-weight: 400; }
.repo:hover { background: #F4F2EB; }
.repo .rn { width: 30px; height: 30px; border-radius: 9px; border: 1.5px solid var(--ink); display: grid; place-items: center; font-family: var(--mono); font-size: 12px; font-weight: 600; background: var(--green-soft); }
.repo.b .rn { background: var(--indigo-soft); } .repo.c .rn { background: var(--amber); }
.repo .rb { display: grid; gap: 2px; min-width: 0; }
.repo .rb b { font-family: var(--head); font-weight: 800; font-size: 17px; }
.repo .rp { font-family: var(--mono); font-size: 12px; color: var(--green); overflow-wrap: anywhere; }
.repo .rd { font-size: 14px; color: #3C3F46; }
.repo .ro { font-family: var(--mono); font-size: 12px; font-weight: 600; background: var(--ink); color: #fff; border-radius: 99px; padding: 3px 10px; white-space: nowrap; }
```

### Callouts (check, warn, info)

```html
<div class="call check"><span class="k">Check</span>You should see the dashboard at localhost.</div>
<div class="call warn"><span class="k">Careful</span>Never paste a key into a public repo.</div>
```

```css
.call { border: 1.5px solid var(--ink); border-radius: 12px; padding: 12px 14px; font-size: 15.5px; }
.call .k { font-family: var(--mono); font-size: 12px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; margin-right: 6px; }
.call.check { background: var(--green-soft); } .call.check .k { color: var(--green); }
.call.warn { background: var(--amber); } .call.warn .k { color: var(--amber-ink); }
.call.info { background: var(--card); } .call.info .k { color: var(--green); }
```

### Rules list (do and don't)

Red rows with a red circle for don'ts, green rows (`li.g`) for dos.

```css
.rules { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.rules li { display: grid; grid-template-columns: 30px 1fr; gap: 12px; align-items: start; border: 1.5px solid var(--ink); background: var(--red-soft); border-radius: 12px; padding: 12px 14px; font-size: 15.5px; }
.rules li.g { background: var(--green-soft); }
.rules i { font-style: normal; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; color: #fff; background: var(--red); font-size: 15px; }
.rules li.g i { background: var(--green); }
```

### Code block with copy button

```html
<div class="code">
  <div class="code-bar"><span>Terminal</span><button class="copy" data-target="c1">Copy</button></div>
  <pre id="c1">npm install -g my-tool</pre>
</div>
```

```css
.code { background: var(--ink); color: #ECEDEF; border-radius: 14px; overflow: hidden; }
.code-bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 10px 8px 14px; border-bottom: 1px solid #2E3138; }
.code-bar span { font-family: var(--mono); font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: #A0A4AE; }
.code pre { margin: 0; padding: 14px; font-family: var(--mono); font-size: 13px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.code pre .ph { color: #8FE3B8; }  /* placeholders */
.copy { font: 700 13px var(--body); background: var(--green-soft); color: var(--ink); border: 0; border-radius: 99px; padding: 5px 13px; cursor: pointer; white-space: nowrap; }
.copy.done { background: #9BE3B6; }
```

### Segmented toggle (for example Mac / Windows)

```html
<div class="seg" role="group" aria-label="Operating system">
  <button data-os="mac" aria-pressed="true">Mac</button>
  <button data-os="win" aria-pressed="false">Windows</button>
</div>
<div class="os-panel" data-panel="mac">…</div>
<div class="os-panel" data-panel="win" hidden>…</div>
```

```css
.seg { display: inline-flex; border: 1.5px solid var(--ink); border-radius: 99px; overflow: hidden; justify-self: start; }
.seg button { font: 600 14px var(--body); background: var(--card); color: var(--ink); border: 0; padding: 7px 16px; cursor: pointer; }
.seg button[aria-pressed="true"] { background: var(--ink); color: #fff; }
.os-panel[hidden] { display: none; } .os-panel { display: grid; gap: 12px; }
```

### Table, FAQ and mock screen

```css
.tests { width: 100%; border-collapse: collapse; font-size: 14.5px; }
.tests th { text-align: left; font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--mute); padding: 10px 12px; border-bottom: 1.5px solid var(--ink); }
.tests td { padding: 10px 12px; border-bottom: 1px solid var(--line); vertical-align: top; }
.tests tr:last-child td { border-bottom: 0; }
.scroll-x { overflow-x: auto; }  /* wrap wide tables */

.faq { display: grid; gap: 8px; }
.faq details { padding: 12px 14px; }          /* give <details> the .box class too */
.faq summary { cursor: pointer; font-weight: 700; }
.faq details p { margin-top: 8px; color: var(--mute); }

/* browser-chrome mock screen: wrap in .box.screen */
.screen { overflow: hidden; }
.chrome { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-bottom: 1.5px solid var(--ink); background: #F2F0E9; }
.dots { display: flex; gap: 5px; } .dots i { width: 9px; height: 9px; border-radius: 50%; display: block; background: #CFCBC1; }
.addr { flex: 1; font-family: var(--mono); font-size: 12px; color: var(--mute); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.scr { padding: 14px; display: grid; gap: 9px; }
```

## 6. Behavior (JavaScript)

The whole interactive layer is two small handlers: copy-to-clipboard with a fallback, and the segmented toggle.

```javascript
document.querySelectorAll('.copy').forEach(function (btn) {
  btn.addEventListener('click', function () {
    var pre = document.getElementById(btn.dataset.target);
    var text = pre.innerText.trim();
    function ok() {
      btn.textContent = 'Copied'; btn.classList.add('done');
      setTimeout(function () { btn.textContent = 'Copy'; btn.classList.remove('done'); }, 1600);
    }
    function fallback() {
      var r = document.createRange(); r.selectNodeContents(pre);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      try { if (document.execCommand('copy')) { ok(); return; } } catch (e) {}
      btn.textContent = 'Selected';
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fallback);
      else fallback();
    } catch (e) { fallback(); }
  });
});

document.querySelectorAll('.seg button').forEach(function (b) {
  b.addEventListener('click', function () {
    document.querySelectorAll('.seg button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    document.querySelectorAll('.os-panel').forEach(function (p) { p.hidden = p.dataset.panel !== b.dataset.os; });
  });
});
```

## 7. Page skeleton

Every page follows this order. Reorder to taste, but keep the rhythm of tag, heading, content.

1. Help or contact card with offset shadow
2. Header: tag, H1 with `<i>`, lede, equation counter, fact grid
3. Dark "truth" callout with honest caveats
4. `<hr>`
5. Sections, each opened by a tag and an H2 with an `<i>` phrase: flow diagram, picker, link rows, checklist, steps with code blocks, mock screens, rules, FAQ
6. Footer, centered, small, muted

## 8. Starter template

A complete, runnable single file. Save as `index.html`, open it, then swap the content.

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My Field Guide</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;800;900&family=Figtree:wght@400;500;600;700&family=Instrument+Serif:ital@1&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{--paper:#F9F8F3;--card:#fff;--ink:#15171B;--mute:#666A72;--line:#E5E2D8;--green:#0E8A5A;--green-soft:#D8F2E5;--indigo:#4A47D6;--indigo-soft:#E4E3FF;--red:#D9362B;--red-soft:#FFE6E2;--amber:#FFF0D3;--amber-ink:#8A5600;--head:"Archivo","Helvetica Neue",system-ui,sans-serif;--body:"Figtree",system-ui,-apple-system,"Segoe UI",sans-serif;--serif:"Instrument Serif",Georgia,serif;--mono:"JetBrains Mono",ui-monospace,Menlo,monospace;color-scheme:light}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--body);font-size:16.5px;line-height:1.58}
a{color:var(--green);font-weight:600}p{margin:0}
.wrap{max-width:680px;margin:0 auto;padding:22px 16px 48px;display:grid;gap:40px}
section,header{display:grid;gap:16px}
.box{background:var(--card);border:1.5px solid var(--ink);border-radius:14px}
.tag{justify-self:start;font-family:var(--mono);font-size:12px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;border:1.5px solid var(--ink);border-radius:99px;padding:4px 12px;background:var(--card)}
.tag.g{background:var(--green-soft)}
h1,h2,h3{font-family:var(--head);margin:0;text-wrap:balance}
h1,h2{font-weight:900;letter-spacing:-.035em}
h1{font-size:clamp(38px,10.5vw,58px);line-height:1}h2{font-size:clamp(26px,7vw,34px);line-height:1.08}h3{font-weight:800;font-size:19px}
h1 i,h2 i{font-family:var(--serif);font-weight:400;font-style:italic;letter-spacing:0;background:linear-gradient(transparent 68%,var(--green-soft) 68%);padding:0 2px}
.lede{font-size:17.5px}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.fact{padding:10px 12px;display:grid;gap:2px}
.fact span{font-family:var(--mono);font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
.fact b{font-weight:600;font-size:15px}
.truth{background:var(--ink);color:#ECEEF2;border-radius:16px;padding:18px;display:grid;gap:10px}
.truth h3{color:#fff}.truth ul{margin:0;padding-left:20px;display:grid;gap:7px}.truth b{color:#8FE3B8}
.code{background:var(--ink);color:#ECEDEF;border-radius:14px;overflow:hidden}
.code-bar{display:flex;justify-content:space-between;align-items:center;padding:8px 10px 8px 14px;border-bottom:1px solid #2E3138}
.code-bar span{font-family:var(--mono);font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#A0A4AE}
.code pre{margin:0;padding:14px;font-family:var(--mono);font-size:13px;line-height:1.6;white-space:pre-wrap;word-break:break-word}
.copy{font:700 13px var(--body);background:var(--green-soft);color:var(--ink);border:0;border-radius:99px;padding:5px 13px;cursor:pointer}
.copy.done{background:#9BE3B6}
.call{border:1.5px solid var(--ink);border-radius:12px;padding:12px 14px;background:var(--green-soft)}
.call .k{font-family:var(--mono);font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;margin-right:6px;color:var(--green)}
:is(a,button,summary):focus-visible{outline:3px solid var(--green);outline-offset:2px}
footer{font-size:14px;color:var(--mute);text-align:center}
</style>
</head>
<body>
<main class="wrap">
  <header>
    <span class="tag g">Free guide</span>
    <h1>Build something useful. <i>Make it look obvious.</i></h1>
    <p class="lede">One short paragraph that says what this page helps the reader do.</p>
    <div class="facts">
      <div class="box fact"><span>Time</span><b>20 minutes</b></div>
      <div class="box fact"><span>Cost</span><b>Free</b></div>
    </div>
  </header>

  <aside class="truth" aria-labelledby="h-truth">
    <h3 id="h-truth">The 30-second truth</h3>
    <ul><li>What this does <b>not</b> do.</li><li>The honest limit the reader should know first.</li></ul>
  </aside>

  <section aria-labelledby="h-1">
    <span class="tag">Step 1</span>
    <h2 id="h-1">Install it. <i>One command.</i></h2>
    <div class="code">
      <div class="code-bar"><span>Terminal</span><button class="copy" data-target="c1">Copy</button></div>
      <pre id="c1">npm install -g my-tool</pre>
    </div>
    <div class="call"><span class="k">Check</span>Run <code>my-tool --version</code> and you should see a number.</div>
  </section>

  <footer>Made with paper, ink and one idea.</footer>
</main>
<script>
document.querySelectorAll('.copy').forEach(function(btn){btn.addEventListener('click',function(){
  var pre=document.getElementById(btn.dataset.target),text=pre.innerText.trim();
  function ok(){btn.textContent='Copied';btn.classList.add('done');setTimeout(function(){btn.textContent='Copy';btn.classList.remove('done')},1600)}
  try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(ok,function(){btn.textContent='Select + copy'})}else{btn.textContent='Select + copy'}}catch(e){btn.textContent='Select + copy'}
})});
</script>
</body>
</html>
```

## 9. Accessibility and responsive rules

- Contrast: ink on paper and ink on white pass AA. Check `--mute` (`#666A72`) only for secondary text of 13px and up.
- Keep the 3px green `:focus-visible` outline on every link, button and `summary`.
- Mark decorative arrows and operators `aria-hidden="true"`. Give a counter row an `aria-label` that reads the whole equation.
- Respect `prefers-reduced-motion` by turning off smooth scrolling.
- Wrap wide tables and JSON in `overflow-x: auto`. Use `overflow-wrap: anywhere` on inline code and paths.
- Use `clamp()` for headings so they scale without breakpoints. The one breakpoint is max-width 380px, where every 2-column grid collapses to one column (section 14).
- The system is light only. Adding dark mode means redefining every token, including `--green-soft` style tints, under `prefers-color-scheme: dark`.

## 10. Adapting to a new app

1. Decide your meanings first (for example green = success, indigo = info, red = destructive, amber = pending) and rename or keep the four color pairs.
2. Keep the structure: paper, card, ink, mute, line. Change hex values only if contrast stays above 4.5:1.
3. Keep the four font roles. Swapping a family is safe if the replacement has a heavy display weight, a readable body, a true italic serif and a mono.
4. For a dashboard, reuse `.box`, `.count`, `.fact`, `.tag`, status chips (`.st.ok`, `.st.cool`) and tables. Add a 2-column grid at 900px and a wider `.wrap`.
5. For a marketing site, reuse the header, picker, link rows and FAQ, and add a sticky `.jump` nav.

### Pre-ship checklist

- [ ] Every card has a 1.5px ink border and no blurred shadow
- [ ] Each color keeps exactly one meaning across the page
- [ ] Each H1 and H2 has one `<i>` serif phrase
- [ ] Tags, numbers and captions use JetBrains Mono
- [ ] Layout holds at 360px width with no sideways scroll
- [ ] Copy buttons work and show "Copied"
- [ ] Focus outlines are visible with the keyboard
- [ ] Fonts have fallbacks in each stack

## 11. Extended palette

Sections 2 and 5 list the main tokens. The source page also uses these one-off tints. Add them as variables if you reuse them more than twice.

| Value | Where it is used |
| --- | --- |
| `#F4F2EB` | Hover background on link rows |
| `#F1EFE8` | Hover background on jump links |
| `#F2F0E9` | Mock browser chrome bar |
| `#E9E6DE` | Avatar image placeholder |
| `#D8D4CA` | Hairline border inside mock screens (provider rows, JSON box) |
| `#CFCBC1` | Window dots in the mock chrome |
| `#F6F5F0` | JSON or output box background |
| `#F2FBF6` / `#F4F4FF` / `#FFF6F5` | Input backgrounds for green, indigo and red states |
| `#3C3F46` | Body text inside list rows (slightly softer than ink) |
| `#9BE3B6` | Copy button after a successful copy |
| `#8FE3B8` | Mint highlight on dark backgrounds |
| `#2E3138` | Divider inside dark code blocks |
| `#A0A4AE` / `#BFC2CA` / `#C6C9D0` | Muted text on dark backgrounds (code bar label, node subtitle, counter label) |

## 12. More components

### Jump navigation

A 2-column grid of small outlined links with a numbered circle. Use `.i` or `.r` on a link to tint its circle.

```html
<nav class="jump" aria-label="Jump to a step">
  <a href="#step-0"><span>0</span>Get ready</a>
  <a class="i" href="#step-1"><span>1</span>Install</a>
</nav>
```

```css
.jump { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.jump a { display: grid; grid-template-columns: 26px 1fr; gap: 8px; align-items: center; padding: 8px 10px; background: var(--card); border: 1.5px solid var(--ink); border-radius: 10px; color: var(--ink); text-decoration: none; font-weight: 600; font-size: 14.5px; }
.jump a span { width: 24px; height: 24px; border-radius: 50%; background: var(--green-soft); display: grid; place-items: center; font-family: var(--mono); font-size: 12px; }
.jump a.i span { background: var(--indigo-soft); }
.jump a.r span { background: var(--red-soft); }
.jump a:hover { background: #F1EFE8; }
```

### Step section with sub-step key

Wrap each step in `.step` (adds scroll offset for anchor links). Inside it, `.sub` holds a sub-step whose heading starts with a mono key such as `0.1`. Put `optB` on the parent to switch every accent to indigo.

```html
<section class="step" id="step-0">
  <span class="tag g">Step 0</span>
  <h2>Get ready. <i>Four checks.</i></h2>
  <div class="sub"><h3><span class="k">0.1</span>Install Node.js</h3>
    <ol class="steps"><li>Open nodejs.org</li><li>Run the installer</li></ol>
  </div>
</section>
```

```css
.step { scroll-margin-top: 14px; }
.sub { display: grid; gap: 12px; }
.sub h3 { display: flex; align-items: center; gap: 10px; }
.sub h3 .k { font-family: var(--mono); font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 8px; border: 1.5px solid var(--ink); background: var(--green-soft); }
.optB .sub h3 .k { background: var(--indigo-soft); }
ol.steps { margin: 0; padding-left: 22px; display: grid; gap: 7px; }
ol.steps li::marker { font-family: var(--mono); font-weight: 600; color: var(--green); }
.optB ol.steps li::marker { color: var(--indigo); }
```

### Need-list item (what you need and where it is used)

```css
.map { display: grid; gap: 10px; }
.mapi { padding: 12px 14px; display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; align-items: start; }
.mapi b { font-size: 16px; }
.mapi .for { grid-column: 1 / -1; font-family: var(--mono); font-size: 11.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--green); }
.mapi .where { grid-column: 1 / -1; font-size: 14.5px; }
.go { font-family: var(--mono); font-size: 12px; font-weight: 600; background: var(--green-soft); border-radius: 99px; padding: 3px 10px; text-decoration: none; color: var(--ink); white-space: nowrap; }
.go.i { background: var(--indigo-soft); }
```

### Free vs limited split box

```css
.split { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.split .box { padding: 14px; display: grid; gap: 8px; align-content: start; }
.split ul { margin: 0; padding-left: 18px; display: grid; gap: 5px; font-size: 14.5px; }
.split .fr { background: var(--green-soft); }   /* what works */
.split .lm { background: var(--amber); }        /* what is limited */
```

### Status chips, key input, mini button, provider row

Use these inside mock screens to draw app UI.

```html
<div class="row"><div class="prov"><span class="ord">1</span><div>Provider A<small>primary</small></div><span class="st ok">Ready</span></div></div>
<div class="row"><div class="keyline"><span>sk-••••••••</span><button class="mini">Add</button></div></div>
```

```css
.row { display: flex; align-items: center; gap: 10px; }
.mk { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--green); color: #fff; font-family: var(--mono); font-size: 11px; font-weight: 600; flex: none; }
.optB .mk { background: var(--indigo); }
.prov { flex: 1; display: grid; grid-template-columns: 22px 1fr auto; gap: 10px; align-items: center; border: 1px solid #D8D4CA; border-radius: 10px; padding: 8px 10px; font-size: 14px; }
.prov .ord { font-family: var(--mono); font-size: 12px; color: var(--mute); }
.prov small { color: var(--mute); font-size: 12px; display: block; }
.st { font-family: var(--mono); font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 99px; }
.st.ok { background: var(--green-soft); color: var(--green); }
.st.cool { background: var(--amber); color: var(--amber-ink); }
.keyline { flex: 1; display: flex; justify-content: space-between; align-items: center; gap: 8px; border: 2px solid var(--green); background: #F2FBF6; border-radius: 10px; padding: 8px 10px; font-family: var(--mono); font-size: 13px; }
.optB .keyline { border-color: var(--indigo); background: #F4F4FF; }
.mini { font: 700 12.5px var(--body); background: var(--ink); color: #fff; border-radius: 7px; padding: 4px 10px; white-space: nowrap; border: 0; }
```

### Wrong-state input and JSON box

```css
.json { flex: 1; font-family: var(--mono); font-size: 12.5px; background: #F6F5F0; border: 1px solid #D8D4CA; border-radius: 10px; padding: 10px; line-height: 1.6; overflow-x: auto; white-space: pre; }
.json .x { color: var(--red); font-weight: 600; text-decoration: line-through; }   /* wrong value */
.badkey { flex: 1; display: grid; gap: 6px; }
.badkey .in { display: flex; justify-content: space-between; align-items: center; border: 2px solid var(--red); background: #FFF6F5; border-radius: 10px; padding: 8px 10px; font-family: var(--mono); font-size: 13px; }
.badkey .in i { width: 20px; height: 20px; border-radius: 50%; background: var(--red); color: #fff; font-style: normal; display: grid; place-items: center; font-size: 12px; font-weight: 700; }
.badkey small { color: var(--red); font-weight: 600; font-size: 12.5px; }
```

### Avatar and footer

```css
.avatar { width: 46px; height: 46px; border-radius: 50%; object-fit: cover; border: 1.5px solid var(--ink); display: block; background: #E9E6DE; }
footer { display: grid; gap: 6px; font-size: 14px; color: var(--mute); text-align: center; padding-top: 6px; }
footer .from { font-family: var(--head); font-weight: 800; font-size: 16px; color: var(--ink); }
footer .from i { font-family: var(--serif); font-weight: 400; }
```

Use a real `<img class="avatar">` when you have a photo, and the `.mono-av` initial circle from section 5 when you do not.

## 13. Motion and interaction states

The source page is almost static, and that is part of the look. This is everything it does, followed by an optional extension that stays in style.

| Element | Behavior in the source |
| --- | --- |
| Page anchors | `scroll-behavior: smooth`, switched off under `prefers-reduced-motion: reduce` |
| Link rows, jump links | Background shifts to a slightly darker paper on `:hover`, with no transition |
| Copy button | Text changes to "Copied" and the background to `#9BE3B6` for 1.6 seconds, then resets |
| Segmented toggle | Instant swap of the active pill and the visible panel (`hidden` attribute); picks Windows automatically when `navigator.platform` matches |
| FAQ | Native `<details>` open and close, no custom animation |
| Keyboard focus | 3px green outline with 2px offset |
| Keyframes, transitions, transforms | None |

**Optional extension (not in the source).** If you want motion, keep it physical: cards should feel like they press into the page. Keep every duration under 150ms for interactions, and wrap everything in a reduced-motion guard.

```css
@media (prefers-reduced-motion: no-preference) {
  .box, .go, .copy, .seg button, .jump a, .repo { transition: background-color .12s ease, box-shadow .12s ease, transform .12s ease; }

  /* hard-shadow cards lift on hover and press flat on click */
  .pick a:hover { transform: translate(-2px, -2px); box-shadow: 7px 7px 0 var(--green); }
  .pick a.b:hover { box-shadow: 7px 7px 0 var(--indigo); }
  .pick a:active { transform: translate(3px, 3px); box-shadow: 2px 2px 0 var(--green); }
  .pick a.b:active { box-shadow: 2px 2px 0 var(--indigo); }

  /* small buttons press down */
  .copy:active, .mini:active { transform: translateY(1px); }

  /* one gentle entrance per section, no scroll libraries */
  @keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  section, header { animation: rise .3s ease both; }
}
```

Rules for any motion you add: move by at most 8px, never bounce or spin, never animate colors between different meanings, and never block content behind an animation.

## 14. Responsive behavior

| Width | What changes |
| --- | --- |
| Above 380px | Single 680px column. `.facts`, `.jump`, `.split` and `.pick` stay 2-column. `.count` stays a 5-cell row. |
| 380px and below | `.facts`, `.jump`, `.split` and `.pick` collapse to one column. |
| Any width | Headings scale with `clamp()`. Tables and JSON boxes scroll inside their own container. Long paths wrap with `overflow-wrap: anywhere`. |

```css
@media (max-width: 380px) { .facts, .jump, .split, .pick { grid-template-columns: 1fr; } }
```

For a desktop-first app, raise `.wrap` to `max-width: 1080px` and add `@media (min-width: 900px) { .grid-2 { grid-template-columns: 1fr 1fr; } }` for card grids. Keep copy lines under about 70 characters.

## 15. Voice and content patterns

The look depends on short, concrete, friendly copy.

- **Heading formula:** a plain statement, then a serif phrase that finishes it ("Two gateways. *Start with one.*", "One gateway. *Many free providers.*").
- **Eyebrow tags:** two to four words that name the section's job ("How it works", "Pick one", "Keep ready", "The GitHub repos").
- **Numbers and time up front:** state time, cost and requirements in the fact grid before any steps.
- **Honesty block:** a dark callout early on that says what the thing does not do, and where numbers are estimates. This builds trust and is part of the style.
- **Checkpoints:** end a step with a green `Check` callout that says what the reader should see. Use an amber `Careful` callout before anything risky.
- **Do and don't rules:** short sentences, green rows for dos and red rows for don'ts.
- **Currency and locale:** the source uses ₹ and India-friendly examples. Match your audience.

## 16. Iconography, imagery and meta

- **No icon library.** Icons are text: numbers in circles, `›` in link pills, `+` and `=` operators, and `✓`, `×` or `!` in colored circles. Keep it that way for the same look, or draw simple 2px-stroke SVG icons in ink.
- **Images:** one circular avatar (46px, 1.5px ink border). Everything else is built with CSS shapes and mock screens rather than screenshots.
- **Mock screens:** a `.box.screen` with a chrome bar (three dots plus a mono address) and a padded body, used to show what the reader should see.
- **Page meta:** set the viewport meta tag, a short `<title>`, `lang="en"`, and `color-scheme: light` in CSS. The source sets no favicon or social card, so add `<meta name="theme-color" content="#F9F8F3">` and an emoji or SVG favicon for a new site.
