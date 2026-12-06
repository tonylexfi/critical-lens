# Critical Lens: item generation principles

These are the rules Team Critical Lens uses to write items for the AI Critique Workbench. They were written for OpenStax Biology 2e §12.2 (Characteristics and Traits) but are meant to carry over to any section.

An **item** is one AI-generated explanation or visual that is either fully accurate or contains exactly one deliberate conceptual error. Students accept or reject it, mark the decisive element, name the principle and justify their answer in Claim–Evidence–Reasoning form before they see any feedback.

## The rules

### 1. One error per item, conceptual not cosmetic
A flawed item contains **exactly one** error, and that error breaks a biological principle a student can name. Typos, arithmetic slips, mislabeled axes and formatting mistakes are not allowed. If you need to say "they added wrong" to explain the error, rewrite the item.

*§12.2 example:* the Yy × Yy summary that reports a 1:2:1 *phenotypic* ratio breaks the dominance principle. A square with a mistyped "YY" in the wrong cell is only a typo.

### 2. Every error maps to a known misconception
Each flawed item names the misconception it targets (`misconception`, `misconception_tag`). Use the misconceptions students actually hold, taken from the education literature, instructor experience or real student answers. Don't invent errors no student would make. Tags used in §12.2:

| Tag | Belief |
|---|---|
| genotype-phenotype confusion | Phenotype directly shows genotype; carriers are visible; genotypic ratio = phenotypic ratio |
| blending inheritance | Alleles merge in a heterozygote and can't separate again |
| codominance as blending | A heterozygote makes one intermediate product |
| population vs. individual | An individual holds every allele found in the population |
| sex-linkage direction | Sons get their X from their father |
| ignores lethality in ratios | Standard ratios apply even when one genotype dies |
| test-cross logic | Any tester works, or recessive offspring could come from a homozygous dominant parent |

### 3. Errors live in the visual and the text equally
Across the bank, vary where the error sits:
- **Text only:** the visual is right and the caption is wrong (#1 Punnett summary).
- **Visual only:** the caption is right and the visual is wrong (#5 MN antigens).
- **Both:** visual and text make the same mistake (#4 snapdragon chart and caption).
- **Visual contradicts its own data** (#7: the diagram's arrow and the son's genotype disagree with the parents shown).

Students should never learn that "the error is always in the paragraph".

### 4. Include accurate items (~40%)
Aim for about 40% of items to be fully accurate. (The §12.2 seed bank has 3 of 10, following the original item plan; add one or two more accurate items as the bank grows.) For these, the student marks the element that carries the key reasoning and defends it. This trains students to recognize sound reasoning, discourages reflexive rejection and gives a correct-acceptance rate alongside the error-detection rate.

### 5. Same misconception, multiple forms (`variant_of`)
Write at least one sibling for important misconceptions, in a **different format** (Punnett, pedigree, text), and link it with `variant_of`. When a student misses an item, the workbench serves an unseen sibling next. This tests transfer, not memory of one picture. In §12.2: #1 (Punnett, flawed) → #2 (Punnett, accurate) and #8 (pedigree, flawed).

### 6. Plausibility test
A flawed item must look as confident, polished and well formatted as an accurate one: same renderer, same tone, same length, no hedging words and no styling differences. Its flawed and accurate versions render from the same `visual_spec` schema. Review check: put the flawed and accurate versions side by side with the answer key hidden. If a reviewer can pick the flawed one *without using biology*, rewrite it.

### 7. Source-grounded or withheld
Every item cites §12.2 evidence (`textbook_evidence`) and lists its checkable claims (`verify_claims`). `verified` stays `false` until a human has checked those claims against the section text. Unverified items show an **UNVERIFIED** badge in dev mode (`?dev=1`) and are withheld entirely in strict mode (`?strict=1`). If a claim can't be supported by the section, drop it or leave it out of the item. Never put a claim in a feedback screen that the textbook doesn't make.

### 8. Difficulty knobs
Set `difficulty` (1–3) using three knobs:

| Knob | Easier | Harder |
|---|---|---|
| **Where the error sits** | Headline claim or the most prominent mark | A buried detail: the third sentence, one arrow out of four |
| **Reasoning steps to reach it** | One step (read the ratio) | Several (infer mode of inheritance → infer carrier genotypes → spot contradiction) |
| **Visual/text agreement** | Visual contradicts text (the clash gives it away) | Visual and text agree on the same wrong idea |

Accurate items also have difficulty: a harder accurate item is one whose correctness depends on a non-obvious step.

## Item checklist
- [ ] Exactly one error (or none), and it breaks a named principle
- [ ] Misconception named and tagged
- [ ] `visual_spec` and (if flawed) `visual_spec_correct` render from data, equally polished
- [ ] `error_target` and `alt_targets` point to rendered element ids
- [ ] `textbook_evidence` cites the section; `verify_claims` lists every checkable fact
- [ ] Linked with `variant_of` where a sibling exists
- [ ] `verified: false` until a human signs off

## How to apply to another section
1. **Pick 3–5 learning objectives** from the section's stated objectives.
2. **List misconceptions per LO.** Aim for 1–3 per LO, from literature, instructors or real student answers. Give each a short tag.
3. **Choose a visual format per misconception.** Use the format where the misconception naturally shows up: ratios → Punnett or bar chart; inheritance paths → cross or pedigree; molecular products → diagram; definitions and scope → text. Add a renderer only if no existing one fits.
4. **Write an accurate + flawed pair** for each misconception from one `visual_spec`. The flawed version changes one element, and the accurate version becomes `visual_spec_correct`. Then decide which items in the bank are shown accurate (~40%) and which flawed.
5. **Add a variant in a second format** for the most important misconceptions and link it with `variant_of`.
6. **Verify against the text.** A human checks every `verify_claims` entry against the section, fixes or drops anything unsupported, and only then sets `verified: true`.
7. **Pilot with the feedback form** (`feedback-form.html`). Collect written reviews from students and SMEs, revise, repeat.
