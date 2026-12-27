# Charts on the phone (`tmviz` 1)

Claude can show a chart or a flow chart in a chat. It writes a file whose name ends in `.tmviz.json` and shows it the way it shows any file. The Android app draws it: you can filter it, narrow a range and tap a point. The desktop shows the same file as an ordinary file card.

You can ask for one in plain words: "show me the build times as a chart".

A chart is data only, there is no code in it. It cannot send anything either: when you tap a point, the question written in the file is put in your message box, and you decide whether to send it.

## The file
| Field | |
|---|---|
| `tmviz` | always `1` |
| `title` | optional |
| `summary` | required: one or two sentences saying what it shows. You see these when the chart cannot be drawn |
| `chart` or `flow` | exactly one of the two |
| `controls` | optional, for a chart: at most 8 |
| `ask` | optional: the question for a tapped point; `{series}`, `{x}` and `{y}` are filled in |

**`chart`**
- `type`: `bar`, `line`, `area`, `scatter` or `pie`. A pie has one series and no negative values.
- `x`: `label`, and `type`: `category` (words, the default), `number` or `time`. A time is written `2026-12-26`, `2026-12-26T14:30:00Z`, or in milliseconds since 1970.
- `y`: `label` and `unit`.
- `series`: a list of `{ "name", "points" }`. A point has `x` and `y` (always a number), and may have a `note` and `tags` (`{ "os": "linux" }`).

**`controls`**
- `{ "type": "filter", "tag": "os", "label": "System" }` picks points by a tag. At least one point must have that tag.
- `{ "type": "range", "axis": "y", "label": "Seconds" }` narrows an axis. A range on `x` needs numbers or times.

**`flow`**
- `direction`: `TB` (top to bottom, the default) or `LR` (left to right).
- `nodes`: `id`, `label`, and `shape`: `box` (the default), `round` or `diamond`. Every id is used once.
- `edges`: `from` and `to` are ids of nodes; `label` is optional.

**Limits:** 256 KB, 20 series, 5000 points in all, 20 tags on a point, 200 nodes, 400 edges, 300 characters for each text. Fields that are not listed here are ignored. If a rule is broken, the phone shows the summary and the file instead of the chart.

## A bar chart with a filter
```json
{
  "tmviz": 1,
  "title": "Build time by day",
  "summary": "Windows builds take about twice as long as Linux ones; Wednesday's was slow because its cache was empty.",
  "chart": {
    "type": "bar",
    "x": { "label": "Day", "type": "category" },
    "y": { "label": "Build time", "unit": "s" },
    "series": [
      { "name": "Linux", "points": [
        { "x": "Mon", "y": 41, "tags": { "os": "linux" } },
        { "x": "Tue", "y": 39, "tags": { "os": "linux" } },
        { "x": "Wed", "y": 74, "note": "cold cache", "tags": { "os": "linux" } }
      ] },
      { "name": "Windows", "points": [
        { "x": "Mon", "y": 83, "tags": { "os": "windows" } },
        { "x": "Tue", "y": 80, "tags": { "os": "windows" } },
        { "x": "Wed", "y": 121, "note": "cold cache", "tags": { "os": "windows" } }
      ] }
    ]
  },
  "controls": [{ "type": "filter", "tag": "os", "label": "System" }]
}
```

## A scatter chart with ranges and a question
```json
{
  "tmviz": 1,
  "title": "Answer time and size",
  "summary": "Larger answers take longer, with one slow small one at 2 KB.",
  "chart": {
    "type": "scatter",
    "x": { "label": "Size (KB)", "type": "number" },
    "y": { "label": "Time", "unit": "ms" },
    "series": [
      { "name": "Requests", "points": [
        { "x": 1, "y": 110 },
        { "x": 2, "y": 940, "note": "first request after a restart" },
        { "x": 4.5, "y": 180 },
        { "x": 9, "y": 260 },
        { "x": 16, "y": 410 },
        { "x": 25, "y": 590 }
      ] }
    ]
  },
  "controls": [
    { "type": "range", "axis": "x", "label": "Size" },
    { "type": "range", "axis": "y", "label": "Time" }
  ],
  "ask": "Why did the request of {x} KB in {series} take {y} ms?"
}
```

## A flow chart
```json
{
  "tmviz": 1,
  "title": "How a release goes out",
  "summary": "A change is tested, then a person looks at it; only a yes publishes it.",
  "flow": {
    "direction": "TB",
    "nodes": [
      { "id": "change", "label": "Change pushed", "shape": "round" },
      { "id": "tests", "label": "Tests run" },
      { "id": "ok", "label": "Did they pass?", "shape": "diamond" },
      { "id": "look", "label": "A person looks at it" },
      { "id": "out", "label": "Published", "shape": "round" }
    ],
    "edges": [
      { "from": "change", "to": "tests" },
      { "from": "tests", "to": "ok" },
      { "from": "ok", "to": "look", "label": "yes" },
      { "from": "ok", "to": "change", "label": "no" },
      { "from": "look", "to": "out" }
    ]
  }
}
```

The three examples are also files, in `test/fixtures/tmviz/`. The check itself is `src/mobile/visual.js`.
