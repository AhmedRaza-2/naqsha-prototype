# Naqsha AI | Final project report

**Residential floor planning for Pakistani plots**

Prototype review · 18 December 2026 · [Source snapshot 71fa6d9](https://github.com/AhmedRaza-2/naqsha-prototype/tree/71fa6d9) · Layout model v18

[Open the planner](https://naqsha-ai.vercel.app/app/) · [Run locally](#9-reproducing-the-work) · [Read the model record](../MODELS.md)

## Executive summary

A family has a 35 × 65 ft plot. They want three bedrooms, three washrooms and a place to receive visitors. Can guests use a washroom without walking through a bedroom? Can the family reach the kitchen without crossing a private room? A bedroom count alone answers neither question.

Naqsha turns a brief like this into alternative floor plans that people can inspect, edit and walk through in a browser. It combines a small language model trained to arrange rooms with software that measures the result. The model proposes where rooms go. The software checks dimensions, access, open space and selected privacy rules. A visitor can then compare the compromises in each draft.

The clearest recorded improvement was in the number of layouts passing the project's rules. Across the same 40 requests, the v18 planner produced **62 layouts passing every check**, compared with **53 for v13**. A request can produce several layouts. These counts do not establish how many households would find a satisfactory design. The difference in average layout quality was small enough to fall within the project's reported variation between runs.

The most important unresolved engineering issue is that the training and browser checkers can disagree. A fresh comparison for this report found **256 disagreements in 1,089 test cases**. Section 7 explains the stair warnings behind the documented discrepancy and why that figure cannot be read as a failure rate for visitors.

> **Intended use**
>
> Use a draft to discuss priorities with a designer. The prototype has no basis for certifying structural safety, local approval, accessibility or construction readiness. Its dimensions, openings and visual details all need independent review before anyone relies on them for building work.

### Reading guide

| If you are… | Start with |
| --- | --- |
| Considering a layout for your family | [The worked example](#2-a-house-on-a-35--65-ft-plot) and [review checklist](#8-what-a-reader-should-check) |
| Assessing the project | [System design](#3-from-a-request-to-a-walkthrough), [training](#5-data-and-training) and [results](#6-what-the-results-show) |
| Maintaining or extending it | [Plan representation](#4-how-a-plan-is-represented), [verification](#7-verification-and-known-defects) and [reproduction](#9-reproducing-the-work) |

## 1. The problem and the scope

Early design conversations often begin with an area label such as “10 marla.” Area leaves out the frontage, the depth, the position of the road and how much space must remain open. Two plots with equal area can support different circulation patterns. A central passage that fits comfortably on one plot may take too much width from bedrooms on another.

Naqsha focuses on rectangular residential plots. It takes the road to be at the front. A *setback* is space reserved between the house and a plot boundary. *Coverage* is the share of the plot occupied by the building footprint under the planner's calculation. Both affect the space available to divide among rooms.

The design has three practical objectives.

1. **Make the brief inspectable.** A visitor should be able to see what the software understood, correct a mistaken number and recognize a preference that had to change.
2. **Offer meaningful alternatives.** Moving bedrooms to a separate wing changes family circulation. Recolouring the same plan does little to answer a layout question.
3. **Keep the decision traceable.** A reader should be able to connect a label on the drawing to a room size, a rule result and the original request.

### Boundaries of the input

The [form validation](../js/main.js) accepts widths of 18–120 ft, depths of 30–200 ft and areas of 3–60 marla. These limits apply together. Further capacity checks can reject a plot within those ranges if the open spaces leave too little room. Use the measured width and depth whenever available.

The planner uses **225 sq ft per marla** internally. Preset names are convenient approximations. For example, the 10-marla preset measures 35 × 65 ft, or 2,275 sq ft, about 10.11 marla by this convention. [Unit conversion](../js/units.js) supports feet, metres and gaz. One gaz is three feet. Dimensions entered through the conversion helper round to the nearest half foot, which can matter near a threshold.

The following values come from the project's [default rule function](../js/layout.js). They describe application behaviour. They carry no claim of legal authority.

| Computed area in marla | Front (ft) | Rear (ft) | Each side (ft) | Coverage limit |
| ---|---:|---:|---:|---:|
| Up to 6 | 5 | 4 | 0 | 75% |
| Above 6 through 8.5 | 10 | 4 | 3 | 70% |
| Above 8.5 through 14 | 12 | 5 | 3 | 65% |
| Above 14 | 20 | 7 | 5 | 60% |

A custom open-space request can override individual defaults. The software cannot infer site-specific conditions such as a corner road, a boundary dispute, a slope or an easement from these dimensions.

## 2. A house on a 35 × 65 ft plot

### Read the brief

The sentence **“35 by 65 feet, 3 bedrooms, 3 bathrooms”** produced the following values in a direct test of the [pattern reader](../js/nlp.js).

| Field | Observed value |
| --- | --- |
| Plot | 35 × 65 ft |
| Bedrooms | 3 |
| Washrooms | 3 |
| Additional notes | None |

This test exercises text parsing alone. To make the next step repeatable, the example below uses the project's [synthetic layout generator](../tools/gen_tree.py) with random seed 5 and balanced room priorities. It illustrates the same plan format and checks used by the planner. A visitor sampling the neural model may receive different rooms and dimensions.

### Work out the space

The two side strips leave **29 ft** of width. The front and rear defaults leave **48 ft** of depth. That puts a 29 × 48 ft rectangle, or 1,392 sq ft, inside the setbacks. The coverage limit alone would allow 2,275 × 0.65 = 1,478.75 sq ft. In this case, the setback rectangle imposes the tighter limit.

The generated example uses 43.5 ft of the available depth and leaves 9.5 ft at the rear. Its central rectangle occupies 29 × 43.5 = **1,261.5 sq ft**. Dividing by 2,275 gives 55.45%, displayed by the checker as 55%. This footprint includes circulation and attached baths. It cannot be read as usable bedroom area.

### Read the drawing

The diagram shows adjacency. The vertical divisions in each column occur at different depths. It omits doors, furniture and wall thickness.

```text
                     ROAD / FRONT — 35 ft
        ┌────────────────┬────────────┬─────────────────┐
 12 ft  │ Lawn · 12 ft   │ Porch · 10 │ Lawn · 13 ft    │
        ├───┬────────────┼────────────┼─────────────┬───┤
        │   │ Master     │ Lobby      │ Drawing     │   │
        │   │ + bath     │ 5.5 × 8.5  │ 12.5 × 14.5 │   │
        │   │ 11 × 15    ├────────────┤             │   │
        │ 3 ├────────────┤            ├─────────────┤ 3 │
        │ f │ Bedroom    │ Passage    │ Lounge      │ f │
        │ t │ + bath     │ 5.5 × 35   │ 12.5 × 18   │ t │
        │   │ 11 × 15.5  │            │             │   │
        │   ├────────────┤            ├─────────────┤   │
        │   │ Bedroom    │            │ Kitchen     │   │
        │   │ + bath     │            │ 12.5 × 11   │   │
        │   │ 11 × 13    │            │             │   │
        ├───┴────────────┴────────────┴─────────────┴───┤
 9.5 ft │                 Rear open space               │
        └───────────────────────────────────────────────┘
```

The left column is 11 ft wide. Each attached bath occupies part of its bedroom rectangle. For example, the master suite has 165 sq ft before subtracting the 4.5 × 7.5 ft bath. That leaves 131.25 sq ft before accounting for construction details. The right column takes the remaining 12.5 ft after allocating 11 ft for the bedrooms and 5.5 ft for circulation.

Both the Python and JavaScript checkers returned **ten passes** for this example. They covered setbacks, coverage, minimum sizes, attached baths, entry orientation, reachability, guest privacy, bedroom access relative to the kitchen, kitchen ventilation and natural light.

### What the checks missed

Every bathroom in this example sits inside a bedroom. A visitor who needs a washroom may have to enter a private suite. The program's guest-privacy check passed, yet the family might reasonably reject the plan for that reason.

The passage also occupies 192.5 sq ft, about 15% of the central rectangle. That space gives each side independent access. A family might prefer a larger lounge and a shorter passage. A useful next comparison would hold the plot and bedroom count fixed, ask for a common washroom, and inspect which room loses space. This is the kind of decision the prototype helps make visible.

## 3. From a request to a walkthrough

```mermaid
flowchart TD
    A[Form or guided questions] --> D[Review dimensions and preferences]
    B[Speech] --> C[Text reader]
    T[Typed request] --> C
    C --> D
    D --> E[Check capacity and choose layout families]
    E --> F[Layout model with grammar constraints]
    F --> G[Parse rooms and check geometry]
    G --> H{Enough suitable layouts?}
    H -->|Yes| I[Rank distinct plans and show trade-offs]
    H -->|No| J{Another preference can change?}
    J -->|Yes| E
    J -->|No| K[Explain the conflict]
    I --> L[Select and edit a floor]
    L --> M[Inspect plan sheet and 3D view]
    L --> N[Use footprint and stairs for upper floor]
    N --> M
```

### Understanding language

A pattern reader extracts familiar phrases and explicit dimensions. A second, learned [request reader](../ml/nlu.py) uses short overlapping sequences of characters to represent words. Closely related spellings can share some of those sequences. A two-layer transformer encoder reads the surrounding words so it can distinguish a number of bedrooms from a number of cars. It predicts tags for words and yes/no features for the sentence.

Training examples include English and Roman Urdu templates with typing and speech errors. The [Urdu handling code](../js/urdu.js) helps bring script input into the request pipeline. This design can handle familiar phrasing while still misunderstanding a mixed-language sentence or an unfamiliar unit. Checking the interpreted fields is especially important when the sentence contains several numbers.

[Voice input](../js/voice.js) can use the browser's speech service or download a Whisper model for local transcription. The fallback distinguishes English tiny.en from multilingual base for Urdu. Microphone access, model download time and device capability all affect this route. A visitor can always use the form to specify dimensions directly.

### Generating alternatives

The [planner](../js/modelplans.js) considers compact plans for plots up to six marla. For larger plots it starts with conventional rows and may add a side corridor or bedroom wing depending on width and bedroom count. In the worked example, the 29 ft internal width and three bedrooms make a wing eligible.

The model proposes multiple drafts. Software rejects malformed outputs and checks the remaining geometry. Ranking and selection favour distinct layouts, so the alternatives can differ in how rooms connect. Refinement can then adjust room boundaries and stairs. This sequence explains why a score taken directly from a model can differ from the score of a finished drawing.

Some requests cannot fit together. The planner can relax style, room emphasis, extra washrooms, porch or bedroom count. Separate stair access and upstairs terraces also have specific fallback messages. Read these messages before comparing drawings. Two layouts can look equally attractive while satisfying different versions of the brief.

### Moving between floors and views

An upper floor depends on the selected ground floor. The model receives a bounding rectangle and the lower stair position. This lets the generator constrain the upstairs landing to meet the stair below. Changing the ground floor can therefore change which upstairs layouts fit.

The [editor](../js/editor.js) transfers space across shared boundaries. Moving a wall increases one room's width at its neighbour's expense. The rule check runs again during editing. The [plan renderer](../js/svg.js) draws the sheet, while the [3D scene](../js/scene.js) and [viewer](../js/viewer.js) support spatial inspection. A PNG download preserves a view for discussion. Keep a separate record of the brief and any compromises so the image remains understandable later.

## 4. How a plan is represented

A picture is convenient for a person to read. The program needs something it can measure and change. Naqsha represents a floor as a series of cuts through a rectangle. This structure is called a **slicing tree**. The whole plot is the root. Each cut produces smaller rectangles. The final rectangles, called leaves, hold rooms or open space.

Here is the example from Section 2 in the project's [plan language](../js/tree.js), indented for reading.

```text
PLOT 35x65 BEDS 3 BATHS 3 FOCUS balanced
H 12 43.5
  [V 12 10 [lawn] [porch] [lawn]]
  [V 3 29
    [void]
    [V 11 5.5
      [H 15 15.5 [master +bath 4.5x7.5 L] [bed +bath 4.5x7.5 L] [bed +bath 4.5x7 L]]
      [H 8.5 [lobby] [passage]]
      [H 14.5 18 [drawing] [lounge] [kitchen]]]
    [void]]
  [void]
```

- **H** stacks parts from the road towards the rear. The top-level cut assigns 12 ft and 43.5 ft, leaving 9.5 ft for the last part.
- **V** places parts from left to right. The first row divides 35 ft into 12, 10 and the remaining 13 ft.
- **Brackets** contain either a room or another cut. A cut with two explicit sizes requires three children. The final child absorbs the remainder.
- **+bath** carves an attached washroom out of a room. The dimensions specify its size and the letter indicates its side.

This representation makes overlap difficult when the cuts are valid. It also limits the designs the model can express. An angled plot boundary, curved wall or arrangement that cannot be formed by successive full cuts needs a different representation or an approximation.

### The roles of the model and the grammar

The [layout transformer](../ml/layoutlm.py) predicts the next token, a small piece of the plan language. Its six layers use eight attention heads and 256-dimensional representations. Attention lets a prediction depend on earlier tokens such as the plot width and previous cuts. The input and output share an embedding matrix. The vocabulary has roughly 330 tokens.

The [decoding grammar](../js/grammar.js) tracks the current rectangle, outstanding brackets and required rooms. At each step it restricts which tokens the model may choose. A left strip cannot consume the entire available width while another strip is still required. If the last slots have to be bedrooms, the model cannot spend them all on optional rooms.

A syntactically correct tree can still place a kitchen far from a useful opening. The [geometric checker](../js/bands.js) therefore examines the resulting rectangles, including which spaces share walls. It uses a graph of possible connections to reason about access. For guest privacy, it asks whether the drawing room can be reached while avoiding bedrooms and their attached baths. This explains precisely why the example passed despite lacking a common washroom.

## 5. Data and training

### Where the examples came from

| Source | Contribution | Main limitation |
| --- | --- | --- |
| [Synthetic Pakistani layouts](../tools/build_v17.py) | The v18 recipe uses the pk17 collection with 66,390 training examples recorded in the model history. Generators can cover many sizes and room counts. | Repeated generator assumptions can become model habits. |
| [ResPlan](../real/resplan_convert.py) and [CubiCasa5K](../real/cubicasa_convert.py) conversions | Broader examples of how rooms fit together, translated into the project's vocabulary. | Housing patterns and drawing conventions can differ from the target setting. |
| [Pakistani plan transcriptions](../real/README.md) | Hand-checked and machine-assisted readings add room dimensions and arrangements seen in practice. | Labels can be misread. A rectangular transcription discards some detail. |
| [Planner-generated examples](../tools/distill.py) | 1,832 selected plans in the v18 record, including narrow three-bedroom homes and two-storey ground floors with turning stairs. | Selection favours what the existing planner already knows how to finish and score. |

These sources overlap in purpose. Their row counts do not measure the number of independent homes. Repeating an example changes its influence during training without adding new evidence about households.

### How v18 was built

1. **Start with v13.** The team reused a checkpoint that already handled upper floors and stair alignment. The [v18 recipe](../ml/run_v18.sh) fine-tunes that checkpoint directly.
2. **Learn from complete plans.** During supervised training the model sees a request followed by a known plan. Each prediction is compared with the next recorded token. The recipe uses six epochs by default, batch size 256, a learning rate of 0.0004 and mirrored examples. It repeats the specified Pakistani datasets 20 times and the planner-generated file four times.
3. **Learn from finished drafts.** The existing planner samples and improves layouts. The pipeline keeps selected successes as examples for the next model. This process, called expert iteration, gives the learner examples of changes that previously required later software corrections.
4. **Compare alternative completions.** The [reinforcement learning stage](../ml/rl.py) samples groups of answers for the same request. It increases the relative preference for higher-reward answers and penalizes excessive drift from the supervised model. The recipe defaults to 600 steps.
5. **Export for the browser.** [ONNX export](../ml/export_onnx.py) packages the trained model for inference. Eight-bit quantization reduces the weight storage needed. A key/value cache reuses attention calculations from previous tokens as the plan grows.

### What the reward encourages

A hard error gives a rule score of zero. Otherwise the rule score is the number of checks passed divided by the number applied. If ten of eleven checks pass, the score is about 0.909. A warning can therefore reduce the score even when the geometry parses correctly.

The [quality measure](../ml/quality.py) adds a second view of the same layout.

| Component | Ground-floor weight | What improves the score |
| --- | ---: | --- |
| Room areas | 30% | Areas near reference sizes, adjusted to the available space |
| Plot use | 25% | Coverage near the modelled allowance |
| Internal unused space | 20% | Fewer large unassigned gaps inside the house outline |
| Proportions | 15% | Fewer unusually long, narrow principal rooms |
| Lounge | 10% | Presence of a lounge in a multi-bedroom home |

The function normalizes over applicable components. Upper floors omit the ground-floor plot-use term. Before any style penalty, v18 uses the following formula.

```text
reward = rule score × (0.8 + 0.2 × quality)
```

For a rule score of 1 and quality of 0.9, the reward is 0.98. With a hard error it remains zero whatever the room sizes. A design from another layout family can receive a further penalty when a style was specified.

The weights encode design preferences. Someone who values a generous courtyard may intentionally choose a lower coverage score. Likewise, the lounge component checks for its presence, which says little about how comfortably a family can gather there.

## 6. What the results show

The comparisons below come from the [recorded model experiments](../MODELS.md). The report review reran the checks in Section 7. It did not retrain the models or repeat the full benchmark.

### Model outputs before browser refinement

| Measure | v13 comparison run | v18 | Interpretation |
| --- | ---: | ---: | --- |
| Drafts passing every rule | 92.7% | 93.9% | Gain of 1.2 percentage points |
| Mean quality | 0.905 | 0.924 | Gain of 0.019 on the project's scale |
| Room-size component | 0.794 | 0.846 | Gain of 0.052 |
| Real-plan perplexity | 9.19 | 9.06 | Slightly lower surprise on held-out plan text |

The [rules evaluation](../ml/evaluate.py) distinguishes a parseable sequence, a valid plan with no hard errors, and a plan passing every check. The v18 recipe requests 400 prompts with four samples apiece for the rules evaluation and two samples per prompt for [quality evaluation](../ml/eval_quality.py). Multiple draws for the same plot share a brief. Counting them as independent households would exaggerate the breadth of the evidence.

*Perplexity* measures how difficult the recorded plan tokens are for the model to predict. Lower is better on a comparable dataset and vocabulary. A low value cannot tell us whether a family likes a room arrangement. The earlier standalone v13 entry records 92.9% passing every rule. The table uses the 92.7% baseline recorded alongside v18 to keep the comparison consistent.

### Finished layouts in the planner

The [browser comparison](../tools/ab_models.py) runs the same requests through the full planner for each model. This includes the software around the neural network.

| Measure over 40 requests per model | v13 | v18 |
| --- | ---: | ---: |
| Layouts passing every check | 53 | 62 |
| Passing layouts per request, averaged | 1.325 | 1.550 |
| Mean quality | 0.920 | 0.928 |
| Score for avoiding unused interior space | 0.919 | 0.971 |

The final row is a score where higher is better. A value of 0.971 does not mean that 97.1% of the floor area was occupied. The quality difference of 0.008 is smaller than the roughly ±0.02 run-to-run variation described by the project. That variation is an informal estimate. There is no published confidence interval here.

Nine extra passing layouts could be concentrated in a handful of easy requests. A stronger evaluation would publish the number of requests with zero, one, two or three passing alternatives and list how often a requested feature was dropped. This would separate the benefit of more choices from the benefit of serving more users.

### Why intermediate models were rejected

| Experiment | What looked promising | What changed the decision |
| --- | --- | --- |
| v14 | Additional local transcriptions reduced perplexity to 9.10. | The small difference was difficult to separate from noise. |
| v15 | More CubiCasa examples reduced perplexity to 8.59. | The recorded realism measure on real-style prompts fell from 0.739 to 0.668. |
| v16 | Additional quality incentives improved room-size scores. | The planner returned no layout for three-bedroom requests on 25 × 45 and 28 × 55 ft plots. |
| v17 | Scaling target sizes to available space improved the offline quality measure. | In the browser comparison, quality fell to 0.909 against 0.926 for that v13 run. |

The v16 failure is particularly informative. A room-size target learned from larger homes can consume the space needed to complete a small house. Evaluating a finished request exposes this failure more clearly than averaging the sizes of rooms that were successfully generated.

### Research prototype for reading a plan image

The separate [U-Net plan reader](../ml/planreader.py) assigns one of eleven labels to each pixel. Its training record lists 4,199 training, 399 validation and 399 test images at 256 × 256 pixels. The [stored test results](../weights/planreader/test_iou.json) give **73.5% pixel accuracy** and **0.403 mean intersection over union**.

Intersection over union divides the area a prediction and its reference share by the area covered by either. A large background region is relatively easy to label. A thin wall shifted a few pixels can overlap very little with its reference. Background scored 0.827, bedrooms 0.487, walls 0.189 and doors/windows 0.195. The last two are essential for reconstructing circulation.

The model record also describes a separate room-count assessment with exact bedroom counts on 49.5% of cases. Local sheets can contain titles, Urdu labels and multiple floors together. The [sample predictions](planreader_on_pakistani_plans.png) illustrate the transfer problem. The checkpoint remains available for research. The reviewed browser package ships the request and layout models only.

## 7. Verification and known defects

The following observations were made on the source snapshot identified at the top of this report, with Python 3.14.0 and Node.js 24.14.0.

| Check | Result | Evidence and scope |
| --- | --- | --- |
| Layout artifact identity | Matched | The 5,165,577-byte layout file's SHA-1 begins with `712ccc1f78`, matching the [manifest](../models/manifest.json). This identifies the local artifact. |
| English pattern parsing | Passed the worked example | The reader extracted both plot dimensions and both room counts. This was a single targeted case. |
| Seeded layout | Ten passes in each checker | Python generated the example. The JavaScript parser read the serialized output and returned the same ten successful checks. |
| [Checker comparison](../tools/verify_js_port.py) | **Failed** | 1,089 cases compared, 44 unparseable in both implementations, 256 mismatches. The script returned a nonzero exit code. |

### Why a layout can earn two scores

In comparison case 14, a 50 × 90 ft plan with two bedrooms and two washrooms earned 1.0 from Python. JavaScript reported a 9.5 ft stair width warning and scored it 0.909091. The [browser rules](../js/bands.js) warn when a turning stair enclosure exceeds 9 ft in width. This is a check on the enclosure represented in the plan.

The repository documents additional browser stair width and length warnings as the cause of the gap with [Python](../tools/bands.py). The rerun reproduced the total and showed stair warnings in the printed examples. The script prints a sample of differences, so this review did not classify every mismatch independently.

The comparison includes intentionally damaged plans. The proportion of mismatches in this collection cannot estimate how often a visitor will encounter a bad drawing. The practical implication is that a model rewarded by Python may receive a different assessment after export.

A repair should define shared examples immediately below, at and above each stair threshold. Both implementations should agree on the severity, message and score for each. After that, rerun the mixed comparison and the [browser tests](../tools/e2e_rules.py), including cases where the stairs have a separate entrance.

### Limits of this review

This review checked source code, local artifacts and selected reproducible cases. It did not measure live-site latency, verify the deployed files, run a device compatibility study or conduct a study with residents or architects. The available results establish how the software behaves under defined tests. They cannot establish satisfaction, general regulatory compliance or construction performance.

## 8. What a reader should check

Use the same brief when comparing alternatives. Record the compromise next to the drawing, especially when the interface reports a changed room count.

| Question | How to inspect it | What the software may miss |
| --- | --- | --- |
| Does the draft match the site? | Check measured frontage, depth, road edge, units and open strips. | Irregular boundaries and local conditions outside the input model |
| Can a guest use the house comfortably? | Trace a route from the gate to the drawing room and a washroom. | A guest route through a private suite |
| Can the family use rooms at the same time? | Trace separate paths from bedrooms to the lounge and kitchen. | Conflicts at a doorway or around furniture |
| What changed upstairs? | Compare both stair positions, the landing and any terrace or projection. | Structural support, headroom and services |
| Is the bedroom usable? | Subtract attached bath space and inspect furniture placement and openings. | Actual clearances after walls, cupboards and finishes |
| What does the 3D view establish? | Use it to inspect sightlines and the sequence of spaces. | Physical performance, accurate sunlight, materials and construction cost |

A useful handover includes the original brief, the selected PNG, a list of changes made in the editor and unresolved questions. For the example in Section 2, the first two questions would be whether visitors need a common bathroom and how much passage space the family is willing to keep.

### Privacy and network boundaries

The layout model runs in the browser. Loading the application still requires fetching assets, including the inference runtime. The [manifest](../models/manifest.json) lists 11,210,254 bytes for the WebAssembly runtime alone. The model's advertised size describes only part of the initial download.

Voice input has different data paths. Browser-provided recognition depends on the browser's service. The local Whisper fallback downloads external code and model files. The landing page can also pass a brief in URL query parameters. Avoid including a street address, names or other identifying details in a brief or a shared link. Plot dimensions and room preferences are normally enough.

## 9. Reproducing the work

### Open the application from a checkout

From the repository root, run the following command with Python installed.

```sh
python -m http.server 5173 --bind 127.0.0.1
```

Open [the local planner](http://127.0.0.1:5173/) in a browser. Try the example in Section 2. Verify the interpreted fields, draft alternatives and compare a route between rooms. Record any fallback messages. A new sampling run can yield different layouts even for identical inputs.

The planner uses HTML and JavaScript modules. The separate landing page uses Vite and has its own dependencies. See the [setup guide](../SETUP.md) for the wider development environment. [Deployment configuration](../vercel.json) disables automatic Git deployment, so a repository update alone does not demonstrate a production release.

### Repeat the worked example

Run the following Python code from the repository root. It uses the rule-based generator and the Python checker. No model training or private data is required.

```python
import random
import sys

sys.path.insert(0, "tools")
import gen_tree
import tree

plan = gen_tree.generate(35, 65, 3, random.Random(5), 3)
assert plan is not None
print(tree.serialize(plan))
checks = tree.check(plan, 3)
for level, name, detail in checks:
    print(level, name, detail)
assert len(checks) == 10 and all(row[0] == "ok" for row in checks)
```

To repeat the text parser check in Node.js and compare the two checker implementations on a larger collection, run these commands separately.

```sh
node --input-type=module -e "import {parseRequest} from './js/nlp.js'; console.log(parseRequest('35 by 65 feet, 3 bedrooms, 3 bathrooms'))"
python tools/verify_js_port.py
```

The comparison can use additional datasets when present. On a checkout without those datasets it generates examples, so the exact number of cases can differ between environments. The known failing result is recorded in Section 7.

### Rebuild or evaluate a model

| Goal | Starting point | Requirements and caveats |
| --- | --- | --- |
| Inspect the inference pipeline | [Model loader](../js/model.js), [grammar](../js/grammar.js), [planner](../js/modelplans.js) | The browser files and runtime are included in the repository. |
| Test finished plans | [End-to-end checks](../tools/e2e_rules.py) | Python, Playwright and a compatible browser. Inspect stairs, kitchen connections and upper floors. |
| Compare releases | [A/B script](../tools/ab_models.py) | Two model folders with matching vocabularies, the ML dependencies and browser tooling. Keep the request set identical. |
| Re-export the layout model | [Export script](../ml/export_onnx.py) and [v18 checkpoint](../weights/layout/v18_rl_model.pt) | Use a separate output directory and compare against the packaged model before replacing files. |
| Repeat training | [Training recipe](../ml/run_v18.sh) and [Kaggle guide](../ml/KAGGLE.md) | Requires prepared datasets, initialization weights and suitable compute. The script searches for `rl_v13_model.pt`. The repository checkpoint is named `v13_rl_model.pt`. Supply the expected name in the training workspace. |

The public checkout includes checkpoints and derived examples. The original collected drawings and complete training directories are excluded. Consequently, a reader can run the planner and inspect its decisions from the repository alone. Reproducing all training results requires access to the appropriate source material, preprocessing steps and split definitions.

## 10. Priorities for the next release

| Priority | Proposed work | Evidence that would show progress |
| --- | --- | --- |
| 1. Align the checkers | Add shared stair cases and compare Python and JavaScript in continuous integration. | Zero unexplained mismatches on a versioned collection, with deliberately broken inputs still detected. |
| 2. Measure success per brief | Store original constraints, relaxed constraints and passing options for every test request. | Publish results by plot width, bedroom count and storeys, including requests with no acceptable result. |
| 3. Evaluate daily use | Ask residents and designers to compare anonymized alternatives for the same brief. | Record route conflicts, guest access, preferred plans and reasons for rejection alongside model scores. |
| 4. Improve local coverage | Separate regional assumptions from geometry and document the origin and review date of each rule set. | A reader can identify which assumptions were applied and which site questions remain open. |
| 5. Reassess image import | Collect appropriately authorized local examples, separate multi-floor sheets and annotate thin walls and openings. | Report held-out local room counts, boundary accuracy and connectivity before enabling the feature. |

## Conclusion

Naqsha's useful contribution is the connection between a household's words and a drawing whose dimensions can be questioned. In the worked example, a reader can follow 35 ft of frontage into three internal columns, see where the bathrooms went and identify a reason to ask for a different arrangement. That is a concrete outcome even when the first draft is rejected.

The recorded v18 results support continued use as a concept-planning prototype. One question remains for the next evaluation. How often can the system give a family at least one layout that keeps its essential requirements, passes consistent checks and works for the way that family uses a home?
