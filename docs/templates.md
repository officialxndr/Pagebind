# Writing ready-made templates

The ready-made templates are plain text, in `src/shelf`, one file for each category. The first line of a file is the name of the category, and the number in front of the file's name decides the order. `npm test` reads all of them and says what is wrong with any line it does not understand.

A template starts with a heading: a picture, a name, and what it is for. A cover from the app can follow in brackets: `hills`, `dusk`, `sea`, `forest`, `blocks` or `paper`.

```
# 🪴 Plant care | Each plant, where it stands and when it last had water. [forest]
+ Room: Kitchen, Bedroom; Watered date; Light: Low, Bright; Photo files
> gallery; board Room; calendar Watered
- Monstera; Kitchen; -2; Bright
~ ## Repotting | - [ ] New soil
```

If the next line starts with `+`, the template is one database:

- `+` its properties. `Room: a, b` is a select, `Tags+: a, b` can have several, `Stage!: a, b` is a status. Otherwise the last word is the type: `number plain percent bar stars date time dates check url email phone place person files`, or nothing for text. `Left = {Goal} - {Saved}` is a formula, and `Left bar = …` draws it as a bar.
- `>` its views, the first one being what people see first: `table`, `table by Due`, `table last Due`, `table where Status not Done` (also `=`, `<`, `>`), `board Stage`, `calendar Due`, `timeline Start / End`, `gallery`, `list`, `map Where`, `form`, `dash Category / Cost`, and the charts `bar`, `share`, `avg` and `line`, such as `bar Category / Cost`, or `bar Cost` for one bar for each item. Do not put a map first: its picture in the gallery would load map tiles. Put `Name: ` in front to give a view its own name. A table of everything is added if there is none.
- `-` an example: its name, then a value for each property in order, without the formulas. Dates are days from today (`-2`), with a time (`3 14:30`) or an end (`3..9`). Checkboxes are `y` or `n`. A place can carry where it is: `Kyoto@35.01,135.77`.
- `~` the text that every new item starts with, with ` | ` between its lines.

Otherwise it is a page. Its text is Markdown with a few short forms: `[]` is a to-do, `!! 💡 text` a callout, `?? Question :: Answer` a toggle, and `<<`, `||` and `>>` on lines of their own start, divide and end columns.

A database goes into a page with `@ 🧹 Chores`, then the same lines as above, then an empty line. One database can link to another above it: `Project > Projects`, or `Project >% Projects` to show there how much is done.
