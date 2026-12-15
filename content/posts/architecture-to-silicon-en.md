---
title: "Are We Actively Discarding Our Best Chip Designs?"
date: "2026-12-15"
summary: "The EDA field faces a fundamental problem: the design abstraction that powered decades of semiconductor progress is steadily losing its validity."
tags: ["EDA", "Computer Architecture", "3D IC", "SRAM", "DFT", "DFM"]
draft: false
lang: "en"
pair: "architecture-to-silicon"
scripts: ["assets/blog/widgets/architecture-to-silicon.js"]
contact: true
---

**The EDA field faces a fundamental problem: the design abstraction that powered decades of semiconductor progress is steadily losing its validity.**

How can we reliably predict, verify, and optimize a chip's behavior on real silicon while the design is still early enough to change?

> [!QUESTION] Core Tension
> Early in the design cycle, decision freedom is at its peak while reliable information is at its scarcest. By the time physical implementation and silicon testing deliver clear answers, the cost of changing the design is prohibitive.

## 1. Layered Abstraction Is Breaking Down

For decades, the semiconductor industry moved at extraordinary speed largely because of layered abstraction. Each layer focused on its own optimization objective while assuming the models handed up from the layer below were faithful enough.

Throughout the era of planar scaling, this division of labor worked remarkably well. With advanced process nodes and 3D integration, the constraints that decide whether a product succeeds or fails no longer stay within a single layer; they couple and constrain one another across layers.

| Layer | Traditional Objective | Cross-Layer Constraints Easily Missed |
| --- | --- | --- |
| Architecture | IPC, throughput, bandwidth | Sustainable frequency, data movement, thermals |
| RTL / Logic | Power, performance, area (PPA) | Physical implementability, verification complexity |
| Physical Design | Timing, wirelength, congestion | Power delivery, thermal coupling, packaging |
| Custom Design | Delay, power, area | Process variation, mismatch, Vmin |
| DFT | Fault coverage, test time | Test cost, escape rate, fault diagnosis |
| DFM | Manufacturability, yield | Systematic defects, product-level yield |

The most dangerous failure mode in chip design today is not an obvious blunder in one layer—it is **every layer achieving its local optimum, only to assemble into a mediocre chip.**

Once downstream physical constraints are simplified away early on, the optimum that front-end teams spend enormous compute to find can break down completely when it meets physical implementation and real silicon.

## 2. When Local Optima Diverge from Real Silicon

The erosion of layered optimization is no longer theoretical. Three recent studies and industry surveys—spanning architecture exploration, manufacturing yield, and system verification—point to the same breakdown.

### 2.1 The Split Between Architectural Simulation and Physical Reality

In 2026, the [CLIP-3D paper](https://arxiv.org/html/2607.12788v2) evaluated 20 architectural candidates per workload under specific 3D die-area and thermal constraints. The authors compared each candidate's early architectural IPC rank against its final throughput rank once physical implementation, thermal limits, and sustainable clock frequency were taken into account:

| Evaluation Criterion | Workload 1 | Workload 2 | Workload 3 |
| --- | ---: | ---: | ---: |
| Architectural Simulation IPC Rank | #1 | #1 | #1 |
| Post-Layout, Thermal & Frequency Throughput Rank | #16 | #17 | #20 |

Across all three workloads, the #1 candidate selected by IPC sank to the bottom of the pack—finishing dead last in one case—with early architectural rankings even showing negative correlation with final throughput.

These simulation results expose a stark risk: **relying on early proxy metrics detached from physical constraints can burn vast compute searching the wrong design space, or even optimizing an objective negatively correlated with the final goal.**

In commercial silicon, physical stacking order alone can reshape thermal and frequency ceilings. In AMD's [Ryzen 7 9800X3D announcement](https://www.amd.com/en/newsroom/press-releases/2024-10-31-the-gaming-legend-continues--amd-introduces-next-.html), engineers relocated the 64 MB 3D V-Cache below the compute die so that the hot CPU cores sit flush against the heat spreader. When an architectural simulator only takes cache capacity as a scalar input, the thermal and frequency gains from simply inverting two silicon layers are completely invisible.

:::widget stack-3d-thermal | Figure 1: 3D Stacking Order and Core Thermal Path | Toggle between conventional stacking and AMD's inverted Ryzen 7 9800X3D stack to compare the thermal resistance path from the compute cores to the heat spreader (schematic).
Static description: Conventional 3D V-Cache stacks 64 MB of cache above the compute die, forcing heat through the cache silicon and bonding interface. AMD's Ryzen 7 9800X3D places the cache underneath so compute cores sit directly beneath the heat spreader, shortening the primary thermal path.
:::

### 2.2 Manufacturing Feedback Reshapes Circuit Design

Cross-layer coupling is not limited to architecture and physical design; it reaches all the way between manufacturing and circuit design.

A 2026 study grounded in [7 nm volume-production SRAM data](https://www.mdpi.com/2076-3417/16/11/5381) found that actual defect distributions on silicon deviated sharply from standard random-defect assumptions. Tracing test and failure-analysis records, the researchers isolated and eliminated dominant systematic defects and reconfigured SRAM redundancy accordingly, raising good dies per wafer from 179 to 184.

Even more revealing than the extra five good dies per wafer is the reversal of information flow: **evidence collected by DFT and DFM on the manufacturing line altered the optimal front-end circuit configuration.** Without feedback from production silicon, standard design-time assumptions alone would rarely arrive at that solution.

### 2.3 Rising Pressure on System-Level Verification

Frontline industry surveys reflect the same surge in cross-layer complexity. In the [September 2026 functional verification study by Siemens EDA and Wilson Research Group](https://blogs.sw.siemens.com/verificationhorizons/2026/09/08/the-2026-functional-verification-study/), the self-reported first-silicon success rate among surveyed IC and ASIC projects fell from **14.4%** in 2024 to **5%** in 2026.

![Source: Siemens EDA & Wilson Research Group Functional Verification Study (September 2026).](../assets/blog/first-silicon-success-bar-en.svg)

These self-reported figures reflect the verification pressure created by modern chip complexity. As the report notes, verification bottlenecks have moved well beyond pure logic correctness into firmware, power, clocking, timing, and system-level interactions.

## 3. Architecture-to-Silicon Co-Optimization

Recognizing the limits of layered abstraction does not mean abandoning abstraction altogether. Pushing SPICE-level physical models directly into an architectural exploration loop is both computationally untenable and defeats the efficiency that abstraction provides.

What we need is **Architecture-to-Silicon Co-Optimization**: bringing decision-critical cross-layer information upstream while preserving exploration efficiency. Three core scientific questions define this direction:

:::steps
1. **How do we build abstractions that preserve decision ranking?** Architectural exploration rarely needs SPICE-level absolute accuracy, but it must answer three questions: which physical factors flip the ranking of candidate designs, which can be safely ignored, and when high-fidelity simulation must be invoked. Underneath lie fundamental problems in surrogate modeling, optimization, and uncertainty quantification.
2. **How do we make architectures resilient to physical defects and process variation?** Within a fixed die-area budget, the same silicon can serve five competing purposes: adding cache capacity, adopting more robust SRAM bitcells, reserving redundant rows and columns, strengthening ECC, or allowing graceful degradation when individual banks fail. These choices span Architecture, Custom Design, DFT, and DFM, yet together determine a chip's commercial value and must be weighed jointly at the architecture stage.
3. **How do we close the loop so post-silicon data guides the next generation?** Traditional chip flows behave like a one-way street that ends once testing finishes. Feeding silicon test and fault-diagnosis results back into upstream design layers turns every tapeout from a standalone delivery into calibration for the next generation's predictive models.
:::

![Figure 3: From a one-way street to a closed loop—feeding post-silicon test and diagnosis back into Architecture, RTL, Physical, and Custom design decisions.](../assets/blog/architecture-to-silicon-loop-en.svg)

## 4. When Design Is No Longer Scarce

Viewed through this lens, current **AI for EDA** research reveals a subtle blind spot.

Most AI for EDA work today tries to answer one question:

> **How to design chips faster?**

Accelerating design iteration certainly matters. Yet the more decisive scientific question ahead is a different one:

> **How to know what chip we should design, before we build it?**

Suppose AI enables a team to generate ten thousand candidate chip designs in a single day. Where does the bottleneck move? Not generation speed—it moves to deciding which one of those ten thousand candidates merits a tens-of-millions-of-dollars tapeout.

**The stronger generative capability becomes, the more valuable reliable evaluation becomes.** If evaluation models remain decoupled from real silicon, faster generation only filters more efficiently for candidates that look strong in simulation while underperforming on silicon—leaving the genuinely best designs behind in the discard pile.

The era of optimizing each layer in isolation is behind us. The scarcest capability in chip design is understanding what architecture wants, what circuits can realize, and what manufacturing can actually deliver—and accounting for all three on the same ledger before tapeout.
