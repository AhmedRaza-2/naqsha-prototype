# Naqsha AI deep learning viva

## Study plan for tomorrow

Start with the layout model. It connects most of the course topics in one example. Read each block, close the file, and explain it aloud in your own words. If you get stuck, reopen only the part you missed.

| Time | Study block | What you should be able to do without notes |
|---|---|---|
| 15 min | [1. Project overview](#1-project-overview) | Explain the project in 45 seconds and name the three models built here. |
| 35 min | [2. Plan language](#2-plan-language) and [3. Datasets](#3-datasets) | Draw a slicing tree, name each dataset's role, and explain why the real image count differs from the training row count. |
| 40 min | [4. Transformer architecture](#4-transformer-architecture) and [5. Supervised training](#5-supervised-training) | Draw the forward pass and explain causal attention, the shifted target, cross-entropy and one weight update. |
| 25 min | [6. Expert iteration and reinforcement learning](#6-expert-iteration-and-reinforcement-learning) | Explain the v18 training order and calculate a sample reward. |
| 20 min | [7. Evaluation](#7-evaluation) and [8. Inference and export](#8-inference-and-export) | Explain what 93.9% and 9.06 measure and why the browser can run the model. |
| 25 min | [9. Request reader](#9-request-reader) and [10. U-Net plan reader](#10-u-net-plan-reader) | Compare the decoder, encoder and CNN, then explain IoU and the domain gap. |
| 20 min | [11. Code walkthrough and practice](#11-code-walkthrough-and-practice) and [12. Mock viva](#12-mock-viva) | Run one example or trace it on paper, then answer the questions aloud. |

**If you have one hour**, spend 5 minutes on the overview, 10 on the tree and datasets, 20 on architecture and supervised training, 10 on RL, 5 on the results, and 10 answering the mock questions. Tomorrow, start with a blank page and redraw the pipeline, a Transformer block, and the U-Net shape. Leave the UI, editor, interiors and 3D details for your next study phase.

## 1. Project overview

**45-second answer**

> Naqsha AI takes plot dimensions and requirements such as bedrooms, washrooms and floors. Its main model is a small GPT-style Transformer that writes a floor plan one token at a time. It writes a slicing tree, which describes how to divide the plot into rectangles. The layout model was originally trained from scratch, and the current v18 starts from our earlier v13 checkpoint. We fine-tuned it on synthetic layouts, converted real plans and plans improved by our planner. Then we used reinforcement learning with a rule checker as the reward. The browser guides generation and ranks the drafts. We also trained a text request reader and tested a separate U-Net that labels pixels in plan photos.

```text
Typed or transcribed request
  -> text patterns + request-reader encoder -> structured requirements
  -> layout Transformer decoder -> slicing-tree tokens
  -> parser, rule checker and planner -> candidate floor plans

Separate experiment: plan image -> U-Net -> pixel classes -> count room regions
```

| Component | What it learns or does | Status in this checkout |
|---|---|---|
| Layout Transformer, v18 | Learns to generate the next plan token given a request and the tokens so far. | Shipped in `models/layout.onnx`. |
| Request reader, NLU v1 | Learns what words and numbers mean in a request and which preferences it names. | Shipped in `models/nlu.onnx`. |
| U-Net plan reader | Learns to classify each pixel in a plan image. | Trained and evaluated. The photo feature is disabled in the checked-in app because the browser artifacts are absent and Pakistani sheets were unreliable. |
| Whisper | A pretrained speech-to-text fallback. The browser code selects the English or multilingual variant. | Used as supplied. The browser can also use its own speech service. |
| Qwen2.5-VL-7B-Instruct | A pretrained vision-language tool used to transcribe some real plan images during data preparation. | Used as supplied. It produces candidate training labels offline. |
| Geometry rules and browser planner | Code calculates geometry, checks it, and improves or selects plans. The 3D scene also comes from code operating on plan geometry. | Deterministic checks and procedural logic sit alongside the learned models. |

**Course distinction.** Supervised learning uses an example answer. Here it has real next tokens, word tags or pixel labels. Reinforcement learning uses a score for an action. Here the action is a generated plan sequence. Inference uses trained weights to make predictions and keeps those weights fixed.

The model status comes from the shipped artifacts and [model record](../MODELS.md). [KAGGLE.md](../ml/KAGGLE.md) is mostly a history of older runs. For v18 use the executable body of [run_v18.sh](../ml/run_v18.sh) and its checkpoint metadata. The comments at the top still contain older version names.

## 2. Plan language

### A request and its answer

A training example is a JSONL row, meaning one JSON object per line. The model reads two fields, `prompt` and `completion`. Fields such as `plot`, `beds`, `style` and `score` help the data builders and evaluation. They only enter the model if that information is actually written as plan text.

```json
{"prompt":"PLOT 30x50 BEDS 2 BATHS 3 FOCUS balanced","completion":"H 10 [lawn] [V 12 [bed] [lounge]]"}
```

This is a teaching example. It parses and tiles the plot, but earns zero rule reward because it lacks a kitchen and drawing room and has the wrong bedroom and washroom counts. The plot is 30 ft wide and 50 ft deep. `H 10` gives 10 ft of depth to the first child. The second child gets the remaining 40 ft. Inside that second child, `V 12` gives 12 ft of width to the bedroom on the left and the remaining 18 ft to the lounge on the right.

```text
                 road / front (y = 0)
           +----------------------------+
   10 ft   |       lawn 30 x 10         |
           +-----------+----------------+  y = 10
   40 ft   | bed       | lounge         |
           | 12 x 40   | 18 x 40        |
           +-----------+----------------+  y = 50
            x=0       x=12             x=30
```

| Token or field | Meaning |
|---|---|
| `H` | Split depth from front to back. |
| `V` | Split width from left to right. |
| `H 10 13 [a] [b] [c]` | Three children. The first two depths are explicit. The last takes the remaining depth. |
| `[bed +bath 5x7 R]` | Bedroom with a 5 ft by 7 ft washroom in its back-right corner. `L` means back-left. A bath can also be a leaf of its own. |
| `void`, `lawn`, `porch`, `courtyard` | Open or non-room space represented explicitly in the plan. |
| `BEDS`, `BATHS`, `FOCUS` | Requested counts and a size preference. E.g. `FOCUS lounge` asks for a larger lounge share. |
| `STYLE wing`, `STYLE corridor`, `STYLE rows`, `STYLE compact` | Layout families. A wing groups bedrooms, a corridor uses a side passage, rows use bands, and compact layouts fit smaller plots. |
| `SRC world` | Source tag for converted public-world data. It gives the model a way to learn source-specific patterns. |
| `STOREYS 2` | Ground-floor request for a two-storey house. The ground floor must contain stairs. |
| `FLOOR 1 BOX ... UP ...` | First-floor request above an existing ground floor. `BOX` gives the rectangle enclosing the built ground floor. `UP` gives the stair rectangle relative to that box. Both use `x y width depth`. |

In `PLOT 35x65 FLOOR 1 BOX 3 12 29 43 UP 0 0 8 12.5 BEDS 3 BATHS 3`, the box starts at plot coordinate `(3, 12)`. The stairs start at `(0, 0)` inside it, so their position on the whole plot is also `(3, 12)`. The upper-floor checker needs a stair at the same position and size. Its tree describes the box, and the parser wraps the surrounding plot in open space.

**Why use this representation?** The model can emit a short sequence of discrete symbols. A geometric parser can turn accepted cuts into exact rectangles and recover the remaining width or depth. Plans then support rule checking and editing. The trade-off is that repeated straight cuts restrict irregular or non-rectangular designs. Malformed brackets or cuts too large for the parent can still produce unusable model text. A tree that tiles correctly can still have inaccessible rooms or poor light.

**Older band format.** A band is one full-width row, with a depth and room widths. A tree can represent the same plan with an `H` root over the rows and a `V` split within each row. The tree can also put an `H` inside a `V`, which is useful for a bedroom wing beside a vertical corridor. The code can read both formats. [Tree format](../tools/tree.py) · [Band format and rules](../tools/bands.py)

## 3. Datasets

### What each source contributed

The counts below describe the repository's recorded datasets. The raw training archives and logs are absent in this checkout. The word **rows** matters because repeated samples and variants can come from the same original plan.

| Data | Repository location or builder | What it contributed |
|---|---|---|
| Synthetic Pakistani plans | `tools/bands.py`, `tools/gen_tree.py`, `tools/gen_upper.py`, `tools/build_v13.py` | `data/pk13` records 72,577 train, 4,591 validation and 8,813 test rows. It adds two-storey examples to older single-storey data. |
| Quality-filtered synthetic plans | `tools/build_v17.py`, `data/pk17` | 66,390 recorded train rows. Copies v13 validation and test files. Main v18 supervised dataset. |
| Planner-finished model drafts | `tools/distill.py`, `data/distill18.jsonl` | 1,832 recorded rows, used four times each in the v18 supervised mix before the mirror multiplier. Some layouts have a plain and a style-tagged prompt. |
| ResPlan | `real/resplan_convert.py`, `data/world11` | Public vector plans converted to trees. The project records 9,928 training rows and 2,334 validation rows. The v18 script adds the training file once. |
| CubiCasa5k for generation | `real/cubicasa_convert.py`, `real/cubicasa_remote.py`, `tools/build_v14.py`, `data/world_cc11` | Converts suitable SVG room polygons to tree text. The recorded mix includes 1,346 train rows. v18 adds that training file once. |
| Pakistani transcriptions | `real/build_real.py`, `real/build_hand.py`, `tools/build_v14.py`, `data/real11`, `data/real13`, `data/real14` | Early vision-derived, hand-transcribed, and later vision-derived data. The old guide reports about 136 training plans across the sources. Each of the three v18 training files is repeated 20 times. |
| v18 RL prompt pool | `data/pk18/train.jsonl` | The recipe uses it to collect unique prompts. The recipe describes adding the distilled examples' requests. RL generates new answers on each step. |
| CubiCasa5k for segmentation | `real/cubicasa_masks.py`, `data/planreader/*.npz` | Same public dataset, different learning task. It uses plan images paired with pixel masks. The code records an official split of 4,199 / 399 / 399. |
| Request-reader sentences | `ml/nlu.py` | Generates 90,000 training and 4,000 held-out template requests, with words, numbers, tags, preferences and noise. |

[Recorded data counts](VIVA_GUIDE.md#3-datasets-what-how-many-and-which-folder) · [Model record](../MODELS.md) · [Exact v18 data arguments](../ml/run_v18.sh)

### How synthetic data is made

1. Sample a plot size and a feasible request. Include different size ranges and preferences.
2. Use rules to set the front, rear and side **setbacks**, the strips where rooms should be kept away from the plot edges.
3. Use a template to place spaces. Small plots can put a car porch next to the front room. Wider plots can support a wing. Randomize dimensions on a half-foot grid so the samples vary.
4. For two storeys, generate a ground floor with stairs. Then generate upper layouts conditioned on the box and stair position from that ground floor.
5. Convert the plan to rectangles and check counts, fit and design rules. The synthetic builders keep strong examples. `build_v13.py` checks that its newly generated pairs pass every rule before saving them.
6. `build_v17.py` additionally filters the v13 training rows by plot-use quality. Its default threshold is 0.82. It groups by its prompt prefix and keeps approximately the best 60% within a group when the threshold would remove too many examples.

**Why train on rule-generated data?** It supplies many correct input and output pairs cheaply. The model learns size and room-pattern relationships from many examples and can sample multiple layouts. The rules and templates also imprint their biases on the model. Real examples, a hybrid planner and separate evaluations help measure and address that. The synthetic generator remains a useful baseline.

[Synthetic two-storey builder](../tools/build_v13.py) · [Filtering](../tools/build_v17.py) · [Corridor and wing generator](../tools/gen_tree.py) · [Upper-floor generator](../tools/gen_upper.py)

### From a real image to a usable training row

- **Collect, check and deduplicate.** `tools/collect.py` gathered candidate images. `tools/verify.py` used OCR to find text and printed dimensions. `tools/build_clean.py` deduplicated and organized the verified images. The historical count is about 10,400 collected and 1,147 cleaned unique images, with an image split of 959 / 115 / 73. Those counts describe image collection. Only a smaller, converted subset becomes layout training rows.
- **Read the dimensions and room types.** Hand transcriptions live under `real/hand/`. Earlier scripts used Qwen2.5-VL to output room lists. `real/extract_vlm2.py` tells the vision model what went wrong and can ask it to try again. `real/assemble.py` puts the lists into bands and normalizes sizes, and the build scripts check that the plan assembles and agrees sufficiently with printed sizes when there is OCR evidence. OCR identifies text, while reconstructing room positions and connections requires geometry or transcription.
- **Convert and filter.** Normalize room names, put the road at the front, use feet, place dimensions on the supported grid, and convert the bands to trees when needed. This process approximates the original, especially when room dimensions or walls are unclear. A hand-transcribed plan with a design-rule error may stay in the real test set to represent what was actually built or drawn. The hand training builder excludes such errors.
- **Convert the public plans.** ResPlan comes as vector geometry. The converter rasterizes room regions to a grid, fits recursive cuts and filters poor fits. The CubiCasa layout converter works from readable SVG regions and likewise converts suitable geometries into trees. The U-Net mask builder instead draws the SVG regions onto a pixel grid aligned to the source image.

[Data collection history](../PROJECT.md#32-data-pipeline-done-in-tools) · [Real data workflow](../real/README.md) · [Hand builder](../real/build_hand.py) · [Vision retry](../real/extract_vlm2.py) · [Public conversions](../real/resplan_convert.py)

### Splits, augmentation and leakage

- **Train** means examples that update weights. **Validation** means examples that help choose a checkpoint. **Test** means a final evaluation set. A split by plot size is more informative than randomly scattering similar layouts for one size across all three sets.
- The synthetic split code groups by width and depth, stratifies by plot-size ranges and preserves earlier holdouts in the v13 builder. The real hand builder reserves examples by plan ID and also includes earlier gold examples in the real test file. Gold means the curated reference set. Silver means automatically transcribed data that passed filters.
- Split before augmentation. `--mirror` adds a left-right copy of each retained training example. Room sides swap, bath corners flip, and first-floor `BOX` and `UP` coordinates change with the geometry. Validation is read without this augmentation.
- Repeating one real row 20 times increases how often its examples contribute gradients. It does not create 20 different houses. The upside is that the small local source is heard more often. The downside is more opportunity to overfit to those plans.
- The split design is visible in the code. A strict leakage audit would use the archived files to check exact plot-size intersections across merged synthetic sets and near-duplicate/source IDs across real sets. An exact-copy statistic only tests what its script compares.

[Synthetic split](../tools/bands.py) · [v13 merge](../tools/build_v13.py) · [Mirroring](../ml/layoutlm.py)

## 4. Transformer architecture

### From text to logits

The layout network is a **decoder-only Transformer**. It is GPT-style because it uses causal self-attention and predicts the next token. The prompt and plan go through the same stack. There is no separate encoder or cross-attention module.

```text
Prompt + newline + previous plan tokens
  -> tokenizer -> token IDs [B, T]
  -> token embedding + learned position embedding [B, T, 256]
  -> dropout -> 6 Transformer blocks
  -> final LayerNorm -> shared-weight output projection
  -> logits [B, T, 357]
```

**B** is the batch size. **T** is the current sequence length. At each position the 357 output scores correspond to possible next tokens. A **logit** is a raw score. **Softmax** turns the scores into probabilities whose sum is one.

| Architecture detail | What to say |
|---|---|
| 357 vocabulary items | Whole words and symbols, including room labels, brackets, tags, special tokens, and numbers. `30x50` becomes `30`, `x`, `50`. Most number tokens run from 0.5 to 150 in half-foot steps. `0` is available for coordinates. |
| `<bos>`, newline, `<eos>`, `<pad>` | Start the sequence, mark the prompt boundary, end the completion, and fill unused batch positions. |
| 256-token context | The prompt and completion share these positions. Training skips examples over the limit. Sampling also stops when it runs out of context. |
| Hidden size 256, 6 blocks, 8 heads | Each token has 256 features. Each attention head has 32 features because `256 / 8 = 32`. |
| Learned position embeddings | A separate trainable vector tells the model where each token is in the sequence. Room order and nested cuts matter. |
| Feed-forward width 1024 | Each block uses a token-wise MLP `256 -> 1024 -> 256` with GELU between the linear layers. |
| Dropout 0.1 | Randomly zeroes selected activations at training time. The code applies it to embeddings and block outputs. Evaluation and generation disable it with `eval()`. |
| Weight tying | The token embedding table and final output projection share the same weights. The output layer has no bias. |
| 4,896,000 parameters | The verified v18 total. The six blocks account for about 4.74 M. Embeddings and final normalization make up the rest. |

### Inside one block

```text
x -> LayerNorm -> linear Q, K, V -> causal attention -> projection -> dropout -> add x -> h
h -> LayerNorm -> linear -> GELU -> linear -> dropout -> add h -> output
```

1. **Query, key, value.** A query is what a token looks for. A key is what another token offers for matching. A value is the information brought forward if the match matters. The model makes the three vectors with a learned linear projection of the input at each position.
2. **Scaled dot-product attention.** Take dot products between the query and keys, divide by `sqrt(32)` for each head, apply the causal mask, then softmax. Take a weighted sum of the value vectors. The scaling keeps large dot products from making the softmax too sharp.
3. **Causal mask.** A position can see itself and earlier positions. It cannot see future answer tokens. So when the position holding the final prompt newline predicts the first plan symbol, it can use the prompt but cannot read the correct first symbol in advance.
4. **Multi-head means eight attention operations in parallel.** Their outputs are concatenated and projected back to width 256. Possible relationships include how a bracket depends on an earlier cut or how a room choice relates to the requested counts.
5. **LayerNorm, residual and MLP.** LayerNorm normalizes features within a token and learns a scale and shift. This implementation normalizes before attention and before the MLP. A residual adds the block's input to its update, giving information and gradients a direct path. The MLP transforms each token's features independently. GELU gives it nonlinearity so the stack can learn more than linear transforms.

You can write the attention formula as `softmax((Q × Kᵀ) / sqrt(head_dim) + mask) × V`. During teacher forcing, all positions can be computed in parallel with the mask. During generation, each new token depends on the token sampled one step earlier.

**Why this model for this task?** The plan language is already a sequence with nested and long-range dependencies. An RNN or LSTM would carry a running hidden state through that sequence. The Transformer directly compares earlier positions through attention and trains in parallel over sequence positions. The U-Net in this project uses convolution because its input and output are pixel grids.

[Tokenizer, Block, LayoutLM and sample](../ml/layoutlm.py) · [Exported vocabulary](../models/vocab.json)

## 5. Supervised training

### Trace one example through `ml/train.py`

1. `read()` loads JSONL rows. `make_example()` makes `[BOS] + prompt + [newline] + completion + [EOS]` and records where the completion begins.
2. `to_tensors()` creates a matrix of IDs, a boolean loss mask, and each row's true length. `get_batch()` removes excess right padding beyond the longest sequence in that batch.
3. `loss_fn()` passes `x[:, :-1]` to the model. It uses `x[:, 1:]` as the targets, so the token at position `t` predicts the token at `t+1`. It also shifts the loss mask. The loss counts only completion targets and `<eos>`. Prompt tokens still enter the model as context. This loss mask and the attention mask do different jobs.
4. For each selected target, cross-entropy is `-ln(p of the correct token)`. If the model gives the correct token probability 0.8, its loss is about 0.223. If the probability is 0.2, its loss is about 1.609. The supervised loss averages the selected token losses. PyTorch takes logits directly and computes the log-probabilities stably.
5. `backward()` computes gradients through the Transformer. A gradient describes how a small change in a weight affects loss. The optimizer uses the gradients to update the weights. The training code clears gradients each step, clips the gradient norm at 1.0, and updates the learning-rate schedule.
6. After each epoch, `evaluate()` runs with weights fixed and averages validation loss by the number of counted tokens. `model.pt` is saved when the chosen validation loss improves. `history.json` and `loss.png` record progress.

```text
One possible sequence       [BOS]  ...  [newline]   H    10   ...   ]    [EOS] [PAD]
Token used as input                        newline   H    10   ...   ]    EOS
Next-token target                            H      10    [   ...  EOS   PAD
Counts toward loss?                         yes    yes   yes  ...  yes    no
```

**Teacher forcing** means that at training time the prefix includes the true previous plan tokens, even if the model would have made a different prediction. At inference it uses its own previously generated tokens. An early error can affect later decisions. This difference is called **exposure bias**. Sampling and scoring full plans in RL and adding well-formed planner examples are two ways the project trains beyond a pure token-loss objective.

### Training settings and why they exist

| Concept | How the layout training uses it |
|---|---|
| Batch, step, epoch | A batch is a set of examples used together. A step updates the model once. An epoch is one shuffled pass over the training mix, with the incomplete last batch dropped here. |
| AdamW | Uses running averages of gradients and their squares to scale updates. Weight decay is applied separately from the gradient-based update. Supervised settings use betas 0.9 and 0.95 and weight decay 0.1. |
| Learning rate | Controls update size. The v18 recipe uses `4e-4` for supervised fine-tuning. The schedule uses a short warmup and cosine decay, so early and late updates are smaller. |
| Gradient clipping | Shrinks gradients if their combined norm exceeds 1.0. This limits unusually large updates. |
| Mixed precision | On CUDA, autocast can use FP16 for parts of the forward pass. The loss uses float logits, and a gradient scaler helps avoid tiny gradients underflowing. This is a training speed and memory technique. |
| GPU-resident dataset | Token IDs and masks are moved onto the training device once. Batches are fetched from there and trimmed to their longest example. |
| DistributedDataParallel, DDP | Supported by `train.py` with `torchrun`. GPUs process different slices of a global batch and synchronize gradients for the same model. In the v18 and v13 shell recipes, GPU 0 trains while GPU 1 evaluates where available. The recipes launch separate processes for different jobs. |
| Regularization and model selection | Dropout, weight decay and augmentation help generalization. Validation loss picks a checkpoint. A widening train/validation loss gap can indicate overfitting. High train and validation loss can indicate underfitting. The v18 recipe uses the main synthetic validation loss for selection. |

### Pretraining, fine-tuning and the v18 recipe

**Pretraining** learns initial weights from a broader or earlier training setup. The project started with a custom model and randomly initialized its earliest weights. Later versions used real and public-world data, including ResPlan in the v11 pretraining stage. **Fine-tuning** starts from existing weights and changes them for the next goal. The project's v18 script uses full-model fine-tuning, updating the layout model's parameters through AdamW.

| What happens in order | File and key settings |
|---|---|
| Prepare supervised examples, including the planner-finished rows | `tools/distill.py`, `data/pk17`, `data/distill18.jsonl`, and real/public extras. |
| Load v13 from a PyTorch checkpoint | `ml/run_v18.sh` looks for `rl_v13_model.pt` in its Kaggle working inputs. The equivalent committed checkpoint is `weights/layout/v13_rl_model.pt`. |
| Fine-tune with next-token cross-entropy | `ml/train.py` uses `--mirror`, batch size 256, learning rate `4e-4`, and six epochs by default. Writes `runs/ft_v18/model.pt`. Evaluates v13 alongside it where resources allow. |
| Start RL from the fine-tuned model | `ml/rl.py` uses `data/pk18` prompts and saves `runs/rl_v18/model.pt`. The saved shipped checkpoint records 600 steps. |
| Evaluate and package | The script compares v13, fine-tuned v18 and RL v18 where applicable. It produces a checkpoint copy `rl_v18_model.pt` and a zip with runs and reports. Export and browser A/B are separate steps. |

**Where v13 came from.** Its recipe starts from v12 and fine-tunes on `pk13`, ResPlan and earlier real sources, then runs RL. The change to two storeys added `FLOOR`, `BOX`, `UP`, `STOREYS`, `0` and `terrace`. The loader copies old embedding rows and initializes added rows, keeping the older token IDs stable.

**What Kaggle does.** It provides T4 GPUs and a notebook working area. The project stages code, datasets and the starting checkpoint as notebook inputs. The run scripts invoke training and evaluation, then package results. Their cleanup commands remove staged inputs in the Kaggle working directory, so the scripts are intended for that temporary copy. The full local archives described in `SETUP.md` are needed to reproduce the recorded run.

[Training code](../ml/train.py) · [v18 recipe](../ml/run_v18.sh) · [v13 recipe](../ml/run_v13.sh) · [Archive layout](../SETUP.md)

## 6. Expert iteration and reinforcement learning

### Expert iteration happens before v18 fine-tuning

```text
Earlier layout model -> drafts -> planner improves them -> rule checks
  -> keep the examples that pass every rule -> add to v18 supervised training
```

`tools/distill.py` uses Playwright to run the planner in headless Chrome. It samples requests including narrow single-storey three-bedroom houses and two-storey ground floors. These mattered because fitting a proper stair or a third bedroom after generation could squeeze existing rooms. The planner repairs and polishes drafts, and the script keeps examples with all checks passed and the requested bedroom count. It serializes them to `data/distill18.jsonl`, deduplicates exact prompt/completion pairs and may save a style-tagged version too. It uses the synthetic holdout files when selecting request sizes.

**Why call it expert iteration or self-distillation?** An earlier model provides proposals, and an improved process supplies better examples for the next model. Here the target is finished plan text. The newer model is trained on that text with ordinary supervised cross-entropy. Classical distillation can instead train on a teacher's soft probability distribution.

### How the reward works

`tools/tree.py` parses the output into rectangles and calls the checks in `tools/bands.py`. The checks look at geometry, requested counts, setbacks, coverage, minimum sizes, attached baths, windows, access and privacy. For reachability, rooms act as nodes in a graph and possible connections act as edges. The checker searches from exterior doors on the ground floor or the stairs upstairs. For guest privacy it checks for a route to the drawing room that avoids bedrooms.

- A parse failure or hard rule error gives a base score of 0. Wrong requested room counts and mismatched upper-floor stairs are examples of hard errors.
- With no hard error, the base score is the fraction of checks marked `ok`. Eight passes out of ten gives 0.8. A plan with warnings can be **valid**. A **perfect** plan passes every check.
- v18 multiplies the base score by `0.8 + 0.2 × quality`. The quality score uses built area, unused interior space, room sizes, room proportions and the presence of a central lounge. Room-size targets come from real-plan statistics and are adjusted to what the plot can hold. The first-floor quality formula omits the ground coverage term.
- If a prompt asked for a family and the final geometry belongs to a different one, v18 multiplies the result by 0.5. The checker identifies the actual family from geometry. It does not give credit just for seeing the `STYLE` token.

**Worked example.** A base rule score of 0.9 and a quality score of 0.75 give `0.9 × (0.8 + 0.2 × 0.75) = 0.855`. The wrong family would halve that to `0.4275`. A base rule score of zero stays zero even if a plan looks spacious.

[Checks and base score](../tools/bands.py) · [Style and quality adjustment](../ml/layoutlm.py) · [Quality formula](../ml/quality.py)

### One RL step in `ml/rl.py`

1. The **policy** is the layout model. Its action at each position is choosing a token. The whole sampled plan receives one reward.
2. Start from the fine-tuned model. Make a frozen copy, the **reference model**. Only the policy's weights update.
3. Pick 32 prompts. The settings request half with a named style if both styled and plain pools exist. Generate eight outputs per prompt, so there are 256 candidate completions per step. The checkpoint records sampling temperature 1.0.
4. Score every completion. Compute `advantage = (reward - group mean) / (group standard deviation + 0.0001)`. Grouping by prompt compares eight answers to the same brief. If every answer receives the same score, their relative advantages are zero.
5. Recompute the policy's log-probabilities of its sampled tokens. A positive advantage pushes up the probability of that sequence's choices. A negative one pushes them down. The rewards are fixed numbers for this gradient step. The checker itself does not need gradients.
6. Add a **KL penalty** to discourage large changes away from the frozen supervised reference. KL divergence measures how differently two probability distributions behave. Here it helps keep the learned plan language while the model chases higher rewards. An easy-to-game reward can still produce weak layouts.
7. Average the objective over the completion tokens, including EOS where generated. Backpropagate, clip gradients, and update with AdamW. v18's RL learning rate is `2e-5`, KL weight is 0.02, and the final checkpoint records 600 steps. The script saves a checkpoint every 50 steps and at the end.

**What GRPO-style means here.** The code uses group-relative normalized rewards with a policy-gradient loss and a reference KL term. It has no learned value critic and does not implement the full clipped policy-ratio objective. For the viva, say **GRPO-style** or **group-relative policy gradient**. You can write the per-token objective as `-advantage × log P(token) + beta × KL_term`. The code uses a sampled-token estimate for the KL term.

| Stage | What supplies feedback | What changes |
|---|---|---|
| Synthetic generation and filtering | Expert-written templates and rules | Training rows |
| Expert iteration | Planner-finished model-generated examples | More training rows |
| Supervised fine-tuning | Target token from the saved answer | Model weights |
| Reinforcement learning | Whole-plan rules and quality reward | Model weights |
| Browser generation | Grammar, preferences and ranking | Token choices and selected plans |

[Expert iteration code](../tools/distill.py) · [RL training loop](../ml/rl.py)

## 7. Evaluation

### Know which question each test answers

| Test | Question and calculation | File |
|---|---|---|
| Raw model generation | Can the model generate good answers on held-out prompts? It samples without the browser grammar. The v18 recipe asks for up to 400 unique test prompts and four drafts each. | [evaluate.py](../ml/evaluate.py) |
| Validity and perfect rate | Valid means the text parses and no check has an error status. Perfect means every rule passes. Count correct bedrooms, baths, room focus and actual family separately. | [evaluate.py](../ml/evaluate.py) |
| Best-of-N, diversity and copying | Best-of-N takes the best rule score among the drafts for a request, then averages. Geometric diversity compares room types on a plot grid. The copy metric checks exact prompt and completion pairs against the listed training file. | [evaluate.py](../ml/evaluate.py) |
| Real-plan perplexity | Run teacher-forced next-token prediction on curated real answers. Perplexity is `exp(mean token loss)`. The same script also samples new layouts for real prompts and compares room-area medians. | [eval_real.py](../ml/eval_real.py) |
| Plot use | Scores coverage, internal waste, room sizes, shape and lounge on valid generated plans. Its held-out prompts come from validation. Its separate real-prompt report can draw prompts from several real splits. | [eval_quality.py](../ml/eval_quality.py) |
| Browser A/B | Runs the same requests through the actual planner with each ONNX model and checks the resulting layouts. There were 40 request runs per model in the reported comparison, with a suite of 20 run twice. | [ab_models.py](../tools/ab_models.py) |
| Export and integration | Checks ONNX decoding, looks at request coverage including style, and runs browser checks on selected plans. | [onnx_check.py](../ml/onnx_check.py) · [coverage.py](../ml/coverage.py) · [coverage_styles.py](../ml/coverage_styles.py) · [e2e_rules.py](../tools/e2e_rules.py) |

The offline evaluation also includes a procedural baseline with one try on ground-floor requests. When discussing a comparison, name the split, types of floor, and number of samples per request. A best-of-several result answers a different question from the quality of a single draft.

### Numbers to quote from the recorded v18 comparison

| Metric | v13 in this comparison | v18 | How to say it |
|---|---:|---:|---|
| Raw held-out drafts passing every rule | 92.7% | **93.9%** | 1.2 percentage points higher. This is a checker-based metric. |
| Held-out plot-use quality | 0.905 | **0.924** | A rubric score on a zero-to-one scale. |
| Held-out room-size quality component | 0.794 | **0.846** | Closer alignment with the rubric's room-size targets. |
| Real-plan perplexity | 9.19 | **9.06** | A small decrease on the same curated evaluation. |
| Browser planner layouts passing every rule | 53 | **62** | Counts of layouts across 40 request runs per model. Several layouts may come from one request. |
| Browser planner mean quality | 0.920 | **0.928** | A small measured difference. The project record notes roughly ±0.02 run-to-run variation for A/B quality. |
| Browser planner internal-space score | 0.919 | **0.971** | Higher is better under the waste rubric. |

If the model always gives the correct target probability 0.25, the loss is `-ln(0.25) = 1.386` and perplexity is 4. Lower perplexity means a higher geometric mean probability for the correct tokens. The reported 9.06 is on the perplexity scale. Compare it using the same tokenizer and comparable data.

**What these tests establish.** The v18 comparison reports gains on several chosen metrics. The checker measures the project's own rules. Local compliance, structural safety and architect approval require independent assessment. Real-plan perplexity measures how well the model predicts known examples. Use the generation and planner evaluations to assess the plans people would see. Detecting near-duplicate or template memorization would require further similarity checks.

**Experiments worth discussing.** v14 added more VLM-read Pakistani plans and had a small perplexity change. v15 improved perplexity with CubiCasa additions but a reported real-style quality measure fell. v16 looked better on some offline measures and failed to produce plans for certain tight three-bedroom requests through the planner. v17 changed the size targets for small plots and still underperformed v13 in the planner comparison. Those are examples of why the project measured both model and application behavior. Several things changed between v13 and v18, so that pair alone cannot isolate the contribution of distillation.

[Results, noise and version history](../MODELS.md)

## 8. Inference and export

1. **Convert fields to a structured prompt.** The browser combines plot dimensions, counts and preferences into the same plan language used in training. Some preferences are applied by the planner rather than the model prompt.
2. **Generate a token at a time.** In PyTorch, `LayoutLM.sample()` can process the prompt together and then cache the keys and values. The browser ONNX graph takes one token per call, including while reading the prompt.
3. **Use the KV cache.** Each layer stores the keys and values of processed positions. For a new token, the layer computes new query, key and value vectors and reuses the older keys and values. This saves recomputing the old prefix at each step. Cache memory grows as the sequence gets longer. The new token still attends over the earlier cached positions.
4. **Constrain sampling.** `js/grammar.js` tracks the partly written tree and masks token choices that would break modeled restrictions such as brackets, cut sizes and required rooms or stair alignment. If the guide runs out of allowed tokens, the sampler can stand aside, so parsing and final checks still matter.
5. **Sample and rank.** Temperature 0.8 is the usual browser default. Lower temperature favors likely tokens more strongly. Nucleus sampling, or top-p, keeps the most likely tokens whose cumulative probability reaches the threshold, 0.97 here after applying allowed-token logic. Top-k instead keeps a fixed number of highest-scoring tokens. The planner samples multiple drafts, validates and may repair them, and aims to return up to three usable, diverse layouts. More samples can improve the odds of a good plan and increase runtime.

| Artifact or tool | What it does |
|---|---|
| PyTorch checkpoint `.pt` | Saves weights and, for the layout model, configuration and training metadata. Useful for loading, fine-tuning and re-export. The v18 file is about 19.6 MB. |
| ONNX | Stores the exported inference graph and parameters. `export_onnx.py` exports a one-token step with token ID, position and past K/V as inputs. Its outputs are logits and updated K/V. |
| Dynamic int8 quantization | ONNX Runtime compresses suitable layout weights to signed 8-bit values and handles applicable activation scales at runtime. Some parts, including the cache interface, remain floating point. Export checks top-token agreement and logit differences against PyTorch on an example. |
| `models/layout.onnx` and `models/vocab.json` | The shipped layout graph is about 5.2 MB. The vocabulary maps token IDs consistently between Python and JavaScript. `manifest.json` has download sizes and version information. |
| ONNX Runtime Web + WebAssembly | Runs the graph inside the browser. The layout model needs no Python service for inference. The browser first downloads the graph and runtime assets. |

Mixed precision reduces training cost. Quantization reduces inference model size and can change numerical results slightly. The grammar constrains individual token decisions. After generation, the rule checker evaluates geometry and the planner can make further changes.

[Exporter](../ml/export_onnx.py) · [Browser sampler](../js/model.js) · [Grammar](../js/grammar.js) · [Planner entry point](../js/modelplans.js)

## 9. Request reader

**Task.** Turn text such as `10 marla, 2 floors, 4 beds, bigger kitchen` into fields. A structured request is what the layout model needs. The browser combines ordinary text patterns with the neural reader. The reader can fill fields that the patterns missed and can override a few counts or setbacks when highly confident. Urdu-script handling in the app includes separate normalization and parsing code. The neural training examples use English and Roman Urdu, such as `do manzil`.

```text
Words and numbers -> character n-grams -> hashed embedding IDs
  -> mean of a word's n-gram embeddings + position embedding
  -> two Transformer encoder blocks
  -> per-token head for field tags
  -> masked sentence mean -> sentence head for preference flags
```

- A **character n-gram** is a short piece of a word. Pieces of `bedroom` can overlap pieces in `bedrom`, which helps with typos. A hash maps each piece into one of 8,192 buckets, with ID zero reserved for padding. Several different pieces can share a bucket. It uses up to 20 pieces per token and a context of 56 tokens.
- The encoder uses two layers, hidden size 64, four attention heads, feed-forward width 160 and learned position embeddings. It can look both left and right in the request because all its text is present at once. Padding is masked in attention and in the sentence average. The saved model has **605,344 parameters**.
- The first head assigns one of 13 tags per token, such as `MARLA`, `BEDS`, `PLOT_W` or `O` for other. This is **token classification**, with cross-entropy and padding ignored.
- The second head predicts 19 sentence labels, such as `floors_2`, `focus_kitchen` and `porch_yes`. Multiple labels can be true together. This is **multi-label classification**, with independent sigmoid probabilities and binary cross-entropy with logits. The total loss adds the two losses.
- Templates generate 90,000 training sentences and 4,000 held-out sentences with different seeds. They vary wording and include spelling and speech-like noise. The model trains with AdamW for five epochs and exports to ONNX. The template test shares the overall data-generation process, so a handwritten test gives another view of performance.

**Results.** The saved metadata reports 99.82% token accuracy, 0.9873 label F1, and 93.3% whole-request accuracy on held-out generated text. Whole-request is stricter because all token tags and sentence labels must match. A small handwritten test of 40 requests had 125 fields. Patterns alone got 95 right and the combined reader got 117. These are two different evaluations. F1 balances precision and recall.

**Say this in the viva.** The encoder reads an existing request and labels it. The main layout decoder writes a new sequence using causal attention. Whisper is a separate speech-to-text model. It supplies text to the same downstream request pipeline.

[NLU training and export](../ml/nlu.py) · [Saved metrics](../models/nlu.json) · [Browser merge](../js/nlu.js) · [Urdu normalization](../js/urdu.js) · [Speech fallback](../js/voice.js)

## 10. U-Net plan reader

### What goes in and what comes out

The task is **semantic segmentation**. For a plan image, predict a label for every pixel. The 11 classes are background, wall, door/window, outdoor, kitchen, living/dining, bedroom, bathroom, hall/entrance, storage and other room. One bedroom pixel and another bedroom pixel receive the same class even if they belong to different rooms. Counting rooms requires a separate region-finding step.

The CubiCasa mask builder reads a plan image and its SVG polygons. It resizes each image to 256 × 256 using the same scale on both axes and adds padding where needed. This is called **letterboxing**. It draws the target polygons with the same scale and offset, painting rooms first, walls second, and doors or windows last. The image becomes a float tensor `[B, 3, 256, 256]` scaled to about −1 to 1. The mask stores one class ID per pixel and has shape `[B, 256, 256]`.

[Mask builder](../real/cubicasa_masks.py)

### Draw the U-Net like this

```text
Input RGB image                      3 channels, 256 x 256
Encoder (channels, spatial size)    24 @ 256 -> 48 @ 128 -> 96 @ 64 -> 192 @ 32
Bottleneck                         384 @ 16
Decoder                            192 @ 32 -> 96 @ 64 -> 48 @ 128 -> 24 @ 256
Output 1x1 convolution              11 @ 256, one score for each class at each pixel
```

1. A **convolution** slides the same learned filter across the image. This weight sharing helps detect a wall edge in different locations. Each block here has two 3 × 3 convolutions with BatchNorm and ReLU. Padding keeps spatial size within the block. ReLU replaces negative activations with zero and gives the network nonlinearity.
2. The **encoder** uses 2 × 2 max pooling between blocks. It shrinks width and height and increases channels so deeper features can summarize larger areas of the image. Pooling also loses some spatial detail.
3. The **decoder** uses bilinear upsampling and concatenates the matching encoder feature map at each scale. These **U-Net skip connections** give it higher-resolution information about edges and thin walls. The Transformer residual connection adds tensors. The U-Net skip here concatenates channels across the encoder and decoder.
4. A **1 × 1 convolution** converts the 24 final features at each pixel into 11 logits. For a hard prediction, `argmax` over classes gives one label per pixel. For the soft Dice loss, softmax gives class probabilities.

The U-Net has **4,416,923 parameters**, a base width of 24, and four down/up steps. Remember **down for context, up for position, skips for detail**.

### How it trains

- **Weighted cross-entropy.** Each pixel compares the predicted class scores with its true class. Class weights are computed from training pixel frequencies using roughly inverse square-root frequency. Thin, uncommon classes therefore matter more than they would with unweighted loss.
- **Soft Dice loss.** Dice measures region overlap. A simple version is `2 × overlap / (predicted area + true area)`. Training uses probabilities instead of hard class decisions and adds smoothing. The code averages over classes present in the training batch. Loss is `weighted cross-entropy + (1 - soft Dice)`.
- **Augmentation.** Rotate by 90-degree increments or flip the image and mask together. Apply contrast, brightness, blur or noise only to the image. Using the same geometric transform keeps the pixels aligned with the labels.
- **Settings and selection.** The Kaggle recipe trains 60 epochs with batch size 32 by default. It uses AdamW, a one-cycle learning-rate schedule and CUDA mixed precision. The saved checkpoint is from epoch 54, selected by the highest validation mean IoU. Test metrics come from a separate split.

### How it was judged

**IoU** means intersection over union. If 60 pixels overlap, the prediction covers 80, and the true region covers 100, the union covers `80 + 100 - 60 = 120` and IoU is `60 / 120 = 0.50`. **Mean IoU** averages IoU across the classes after aggregating their pixel overlaps over the test set. **Pixel accuracy** is the share of all pixels whose labels match. It can look high when background covers much of the image.

| Test measure | Recorded value |
|---|---:|
| Pixel accuracy | 73.5% |
| All-background baseline accuracy | 52.5% |
| Mean IoU | **0.403** |
| IoU examples | Background 0.827, living/dining 0.530, bedroom 0.487, bathroom 0.333, door/window 0.195, wall 0.189 |
| Exact room counts in a separate evaluation | Bedrooms 49.5%, washrooms 52.2%, kitchens 64.0% |

The counting script groups connected pixels of each class and ignores small regions. It compares counts from predicted masks with counts derived from reference masks. One bedroom split into two blobs can be overcounted, and two bedrooms joined into one blob can be undercounted. This explains why pixel scores and usable room counts answer different questions.

**Why the photo feature is disabled.** The training images mostly look like clean European floor plans. Pakistani plan sheets can have title banners, printed dimensions, Urdu text and more than one floor on a page. This is a **domain gap**, a difference between the training examples and the intended inputs. Thin walls also become harder to see after resize. The saved model was unreliable on local sheets. A follow-up experiment could annotate Pakistani pixel masks, crop one floor per sheet and compare 256 and 512 pixel inputs with room-count accuracy as well as IoU.

[U-Net, losses and evaluator](../ml/planreader.py) · [Kaggle recipe](../ml/run_planreader.sh) · [Test IoU file](../weights/planreader/test_iou.json) · [Room-count evaluation](../ml/planreader_counts.py) · [Training curves](../weights/planreader/training_curves.png) · [Pakistani plan examples](planreader_on_pakistani_plans.png)

## 11. Code walkthrough and practice

Open these in your IDE in order. Start at the listed function and explain its input and output before you move on.

| File | Functions or entry point to follow |
|---|---|
| [tools/tree.py](../tools/tree.py) | `parse()` reads the prompt and nested tree, `_layout()` unpacks cuts into rectangles, and `check()` checks geometry then dispatches to floor rules. |
| [tools/bands.py](../tools/bands.py) | `generate()` and `generate_small()` build data. `check_rects()` and `check_upper()` produce named checks. `score()` turns their statuses into one number. |
| [ml/layoutlm.py](../ml/layoutlm.py) | `encode()` and `make_example()` make inputs. `Block.forward()` and `LayoutLM.forward()` return features and logits. `sample()` writes IDs. `reward_styled()` combines checker, quality and style. |
| [ml/train.py](../ml/train.py) | `read()` and `to_tensors()` prepare the dataset. `loss_fn()` shifts the targets. Follow `loss.backward` in the loop via the gradient scaler, then checkpoint selection after validation. |
| [tools/distill.py](../tools/distill.py) | `requests()` chooses example requests. `worker()` calls the planner, collects and serializes high-quality drafts. |
| [ml/rl.py](../ml/rl.py) | `token_logprobs()` reads the sampled tokens' log-probabilities. In `main()` trace sample, score, advantage, KL, backward and optimizer step. |
| [ml/run_v18.sh](../ml/run_v18.sh) | Find the v13 starting weights, training mix, two main training commands, evaluations and files returned from Kaggle. |
| [ml/evaluate.py](../ml/evaluate.py) and [ml/eval_real.py](../ml/eval_real.py) | Compare `run()`, which samples new answers, with `nll()`, which scores the known answer. |
| [ml/export_onnx.py](../ml/export_onnx.py) | `Step.forward()` takes one token and updates the cache. `main()` exports, quantizes and checks the result. |
| [ml/nlu.py](../ml/nlu.py) | `gen()` constructs a labeled dataset. `Reader.forward()` returns token and sentence outputs. `train()` adds both losses. |
| [real/cubicasa_masks.py](../real/cubicasa_masks.py) and [ml/planreader.py](../ml/planreader.py) | `make()` produces an image and mask. `UNet.forward()` produces pixel logits. `dice_loss()`, `train()` and `evaluate()` cover training and testing. |

### Tools to name and what each one does

| Tool | Role in the project |
|---|---|
| Python, PyTorch, CUDA and Kaggle | Python runs the pipeline. PyTorch defines the networks, calculates gradients and saves checkpoints. CUDA lets PyTorch use the T4 GPUs provided by Kaggle. |
| NumPy, Pillow, Shapely, SciPy | Arrays and image/mask processing, vector polygon geometry, and connected-region counts. |
| RapidOCR and Qwen2.5-VL | OCR checks the printed text and dimensions. The vision-language model attempts a structured transcription. |
| Matplotlib and JSON reports | Record loss curves, test metrics and other results so runs can be compared. |
| Playwright and Chrome | Run the real browser planner for expert iteration and end-to-end comparisons. |
| ONNX, ONNX Runtime and WebAssembly | Export and test inference graphs and run the shipped model inside the browser. |

### Run a layout example on your CPU

From the repository root in PowerShell with PyTorch installed, paste this block. It uses the checked-in weights and needs neither the training datasets nor a GPU. It generates with the raw model, then scores the answer.

```powershell
@'
import sys
import torch

sys.path.insert(0, "ml")
import layoutlm as L

torch.set_num_threads(1)
model = L.load("weights/layout/v18_rl_model.pt", "cpu").eval()
torch.manual_seed(17)
prompt = "PLOT 35x65 BEDS 3 BATHS 4 FOCUS balanced STYLE wing"
ids = model.sample([prompt], temperature=0.8)[0]
print("Parameters", sum(p.numel() for p in model.parameters()))
print(L.ids_to_plan_text(prompt, ids))
print("Rule score and failed checks", L.reward(prompt, ids))
'@ | python -B -
```

In the tested CPU run this printed **4,896,000 parameters**, produced a bedroom wing, and returned **`(1.0, [])`**. Sampling results can vary across runtimes. In the tested draft, the root starts with `H 12 47.5`. The three depth bands are therefore **12 ft**, **47.5 ft**, and **5.5 ft** on the 65 ft plot. The front band holds lawn and porch. The middle band contains a separate bedroom wing and guest/family spaces. Try tracing one of the cuts on paper and use its parent rectangle to compute the remaining width.

You can generate sample request-reader labels with `python -B ml/nlu.py gen 3`. For evaluation with the private data restored, start with the commands in the v18 recipe. For a code demonstration in a viva, the small CPU sample is enough to show the checkpoint, prompt, token generation, tree text and rule score.

## 12. Mock viva

Answer these aloud before reading the notes below. Start each answer with one sentence. If the examiner asks for depth, add the code or the worked example.

1. What is the input and output of your layout model?
2. Draw and decode `H 10 [lawn] [V 12 [bed] [lounge]]` on a 30 × 50 ft plot.
3. Why did you use a Transformer for generation and a CNN for the plan reader?
4. How do token embeddings and position embeddings help?
5. What is causal self-attention? What are Q, K and V?
6. How do the eight attention heads relate to hidden size 256?
7. Walk me through one supervised batch, from JSONL to a weight update.
8. Where do the labels come from, and why is the prompt absent from the loss?
9. What changes between training and inference? What is exposure bias?
10. Where did your data come from? Why did you repeat real examples?
11. How would you test for overfitting or leakage?
12. What did v18 start from, and in what order did its stages happen?
13. How do you calculate the reward? Give a number.
14. Why group eight outputs per request? What if all eight earn the same reward?
15. Why use a reference model and a KL term? Is the RL implementation full GRPO?
16. What does 93.9% mean? What does 9.06 mean?
17. Why did the project compare models through the real planner too?
18. How do the KV cache, grammar and int8 export help?
19. Why does the request reader use cross-entropy for one head and binary cross-entropy for the other?
20. Where do the U-Net labels come from? Sketch its architecture.
21. Why use weighted cross-entropy and Dice together? How do you calculate IoU?
22. Why is 73.5% pixel accuracy insufficient for the photo feature?
23. Which components did the project train, and which pretrained models did it use?
24. What are the biggest limitations of this project, and how would you measure an improvement?

### Short answer key

| Q | A strong answer |
|---|---|
| 1 | Input is a structured request containing plot size, room counts and optional tags. Output is a sequence of tokens describing a plan, usually a slicing tree. The geometry code turns that tree into rectangles. |
| 2 | The first cut gives the lawn 10 of the 50 ft of depth. The 40 ft deep remainder has a 12 ft wide bedroom and an 18 ft wide lounge. It tiles well but fails house rules, which are checked separately. |
| 3 | A Transformer can attend to earlier decisions in a generated sequence. U-Net uses local filters and multi-scale spatial features to label an image pixel grid. |
| 4 | The token embedding represents which symbol appeared. The position embedding represents where it appeared. The model adds both vectors before its blocks. |
| 5 | A query matches earlier keys, and the match weights decide which values to combine. Causal attention blocks future tokens. |
| 6 | There are eight heads with 32 features each. Concatenating their outputs restores the 256-wide token representation. |
| 7 | Encode, pad, trim and shift. Predict the next token, calculate completion cross-entropy, backpropagate, clip gradients and take an AdamW step. |
| 8 | The target is the next token of the recorded completion. Training conditions on the request and pays loss on the answer tokens and end marker. |
| 9 | Teacher forcing uses true previous tokens. Inference uses the model's own choices, so mistakes can compound. Inference also freezes weights and disables dropout. |
| 10 | Synthetic generators supply many structured plans. ResPlan, CubiCasa and transcribed Pakistani layouts add real patterns. Repeats increase the local data's influence. Mirrors introduce geometric variation. |
| 11 | Check train versus validation loss, evaluate on held-out plot sizes and real plan IDs, and inspect overlap and near duplicates across data sources. |
| 12 | The v18 run began with v13 weights. Earlier drafts were improved and saved as data for this run. Next came supervised fine-tuning, rule-based RL, and evaluation. Export followed separately. |
| 13 | Hard errors yield zero. Otherwise multiply fraction of checks passed by `0.8 + 0.2 × quality`, then halve on a requested-family mismatch. Example `0.9 × 0.95 = 0.855`. |
| 14 | Eight drafts for the same request provide a common comparison. Rewards above the group's mean get positive advantage. Equal rewards give zero relative advantage, while the KL term can still contribute. |
| 15 | The frozen supervised model gives the policy an anchor. The project uses normalized group rewards and a KL penalty in a simpler group-relative policy-gradient objective. |
| 16 | 93.9% is the reported share of raw held-out v18 drafts passing every rule. 9.06 is exponentiated average next-token loss on curated real plans. |
| 17 | Visitors see samples after constraints, selection and repairs. Offline test performance and final planner performance can move in different directions, as v16 and v17 showed. |
| 18 | The KV cache reuses work for old tokens. The grammar guides new token choices. Int8 quantization makes the layout graph smaller for browser delivery. |
| 19 | Each word needs one mutually exclusive tag, so use cross-entropy. A sentence can express several preferences at once, so use independent sigmoids and binary cross-entropy. |
| 20 | SVG polygons become pixel masks aligned to images. Convolution blocks and pooling shrink the grid, then upsampling plus skip concatenation recover detail and produce an 11-channel output. |
| 21 | Weighted cross-entropy gives rare pixels more influence. Dice rewards overlap. IoU is the overlap area divided by the area covered by either mask. |
| 22 | Background alone gives roughly 52.5% accuracy, walls and doors have low IoU, and bedrooms are counted exactly on about half of the tested plans. Local sheets also differ from training images. |
| 23 | The project trained the layout Transformer, request encoder and U-Net. It uses pretrained Whisper for speech and Qwen2.5-VL during data preparation. |
| 24 | Real local labels are limited, tree geometry is restrictive, and rule scores are proxies for usable design. More checked Pakistani labels, a repeated planner A/B, and independent design review would test different aspects of improvement. |

### Course terms you can connect to your code

| If asked about | Point to this example |
|---|---|
| Parameter vs hyperparameter | An embedding weight is learned. The number of heads, learning rate, dropout probability and RL group size are settings. |
| Logits, softmax and sigmoid | Layout logits represent competing next-token choices. The U-Net's pixel classes also compete. NLU sentence preferences can coexist and use independent sigmoids. |
| Backpropagation vs optimizer | Backpropagation computes gradients using the chain rule. AdamW uses the gradients to change weights. |
| LayerNorm vs BatchNorm | Layout LayerNorm normalizes each token's features. U-Net's BatchNorm estimates channel statistics across batch and spatial positions during training and uses running statistics for evaluation. |
| Vanishing or exploding gradients | Residuals support gradient flow through deep Transformer blocks. Gradient clipping limits very large updates. Loss scaling in mixed precision helps with numerical underflow. |
| Overfitting and underfitting | Compare training and validation curves and hold out real cases. A low training loss alone gives little evidence about new plots. |
| Class imbalance | Background is common and thin walls are rare. The U-Net uses class weights, Dice and mean IoU to give rare classes more attention. |
| Ablation | A controlled run changes one factor while holding others fixed. Comparing v13 and v18 together measures the combined changes. |
| Generalization and domain gap | Synthetic holdouts target new plot sizes. The plan-photo test on Pakistani sheets shows the impact of different page styles. |

**Last rehearsal.** Draw the tree. Draw one Transformer block with Q, K, V and the causal mask. Show which tokens get loss. Say **v13 → prepare better examples → fine-tune → RL → evaluate → export**. Then name one strong result and one real limitation. If you can do that without notes, move to the UI and 3D in the next study phase.
