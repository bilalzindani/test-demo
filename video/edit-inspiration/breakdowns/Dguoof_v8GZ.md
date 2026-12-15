# "send THIS to your editor": a realtor on a rooftop, the big words behind her

[watch](https://www.instagram.com/reel/Dguoof_v8GZ/) · @eightsenses.media · 7.4 s · 9:16 · phonk, about 152 BPM · one take · about 200 words a minute

**Why study it:** a talking head with no cuts at all, but something moves every 0.2–0.5 s. Each phrase has one
key word, drawn huge and blue *behind* the speaker's head. Every other word swaps in front of her, one at a time.
The room around her is black and white and she stays in colour, so every word reads. This is the `room` style in
the studio (`tools/room.py`).

Read at every frame (30 fps, `library.py fbf Dguoof_v8GZ --crop 364:650:282:362`; the reel is a package, so the
crop is the AFTER card). Times are in the edit itself.

## Move by move

| at | what moves | how | sound |
|---|---|---|---|
| 0.00 | the speaker flashes white | frames 1–2: her whole figure filled white at about 80%, then back | scratch at 0.03 s |
| 0.22 | "this", the first big word | flies up from chest height to the top of the frame in about 6 frames, with a vertical motion blur; lands behind her head; "send" small and white at its top-left | |
| 0.23–0.30 | the speaker flashes white again | as the big word lands | thump at 0.43 s ("heartbeat") |
| 0.66 | "editor" | slides in from the left, in front of her | |
| 1.2 | the line leaves | the big word and the small words smear sideways in about 5 frames (a horizontal blur, gone) | the music stops for 0.19 s at 1.21 s; a scratchy swish at 1.42 s |
| 1.90 | "long" | flies up behind her head; "ask how" small at its top-right | |
| 1.9–2.5 | a bar fills | a glossy navy capsule at shoulder height, *behind* her, fills blue left to right at about 4% a frame with a % pill at the tip (24% at 2.00 s, 100% at 2.53 s) | |
| 2.08–2.52 | "it", "would", "take", "them" | one word at a time at hip height, in front of her, each replacing the last. The plain words are outlines only; "them" is solid blue. | |
| 2.95 | | | the music stops for 0.19 s |
| 3.10–3.27 | "long", the bar and "them" leave | one horizontal smear to the left | a whoosh from 3.10 s |
| 3.27–3.43 | "tell" | slides in from the left with a heavy blur and settles *behind* her at waist height, not at the head; "then" small at its top-left | |
| 4.04 | "Claude" | a dark chat card with the prompt and the answer "Here is your reel" and a file chip | |
| 4.94 | "minutes" | big word with "in" small; the bar counts again | |
| 5.9–6.7 | "face" | listing photos tilted in 3D float round her head; "and watch their" small above the big word, "drop" after it | |

## Beat map

| part | seconds | what happens |
|---|---|---|
| hook | 0–1.2 | white flash ×2, "this" flies up behind her, the first smear |
| how long | 1.6–3.1 | "long" + the bar counting to 100% + the swap words |
| the turn | 3.3–4.9 | "tell" from the side, the chat card, "minutes" |
| the payoff | 5.3–7.4 | "face", the photos around her head |

## Take this

- **Grey the room, keep the person in colour.** One mask makes every coloured word read and the person pop.
- **One big word per phrase, behind the head.** Fill it with the room itself tinted blue (the buildings show
  through the letters), so it sits in the place. Small white lead-in words at its corners.
- **Fly it up, smear it out.** In from chest height in 6 frames with vertical blur; out sideways in 5. Vary it:
  "tell" comes from the side and sits low.
- **The words between swap in front.** Outlines for the small words, solid colour for the one that matters.
- **Show the number they say.** "How long" gets a bar that counts to 100%.
- **Open on two white flashes.** Frame one and again as the first word lands, each with a glitch or scratch.
- **Stop the music just before the turn.** A 0.2 s gap at the end of each phrase.
