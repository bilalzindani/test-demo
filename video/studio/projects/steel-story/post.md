# steel-story: posting

## Before it goes up

- [x] `studio.py measure steel-story` flags these:
  - slower cutting than the library's archive reels (1.31 s a shot vs 0.81–1.06): a choice, because the lines are
    short and each needs its picture to land
  - less saturation and contrast: the source film is graded teal and soft, and the archive grade keeps it
  - a flatter loudness range (1.4 LU): a 24 s piece with no quiet part
- [x] `studio.py listen steel-story`: the voice sits 8.1 dB over the music, which reads as lofi and jazz, tense; a
  riser into a boom on the music's drop at 11.1 s, as "They gave it all away" starts
- [ ] replace the scratch voice with a recorded one
- [x] credits: the footage on the end card; the footage and the music in the caption's credit line

## Cover

`post` ranks the "free software" frame first (sharp, with words), but at thumbnail size the red "free" disappears
against his face and shirt. The cover is candidate #3 instead: "2012" in red over the blue, smoky city
(render/steel-story/cover_3.jpg, 0.5 s). It reads at any size and is the hook's own frame. The title card (21.9 s)
is the alternative for a profile grid of films.

## Caption

1. First line: **A studio made a sci-fi film and gave every frame away.**
2. Body:
   - Tears of Steel (2012) was made by the Blender Foundation with free software.
   - The film, the raw footage and the effects files are all free to use, remix and even sell. The only condition
     is credit.
   - This edit is cut from it.
3. Credit line: Footage: Tears of Steel, Blender Foundation, mango.blender.org (CC-BY 3.0). Music: "Twisting" Kevin
   MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 License
   http://creativecommons.org/licenses/by/4.0/
4. Hashtags: #videoediting #blender #opensource #shortfilm #editingpractice

## Hook variants to re-post

| version | opening line | caption first line | cover | posted | plays after 48 h |
|---|---|---|---|---|---|
| A | "In 2012, a small team in Amsterdam made a science fiction film." | A studio made a sci-fi film and gave every frame away. | cover_3 (2012) | | |
| B | "Look at this shot. You're allowed to use it." | Free footage that you can even sell. | the title card | | |

To make B: put the line in vo.txt, regenerate the voice, change the first `say` in edit.json, and render.
