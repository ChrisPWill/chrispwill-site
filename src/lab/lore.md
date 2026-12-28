---
layout: lab.njk
title: Lore
summary: A declarative engine for modelling worlds, beliefs, events and relationships with parsing, persistence, queries and inference.
type: lab
status: active
stage: prototype
role: Creator
featured: true
order: 10
technologies:
  - Rust
  - Chumsky
  - Salsa
topics:
  - parsing
  - programming-languages
  - knowledge-representation
  - incremental-computation
  - databases
draft: true
visibility: public
---

## Why

Lore started from a recurring problem in world-building and simulation: facts about a world are rarely just a bag of records. They have identity, chronology, ownership, relationships, beliefs, contradictions and different observers who may know different things.

The project explores whether those concepts can be expressed through a small declarative language backed by a semantic engine rather than being hard-coded separately into every simulation or story tool.

## What it does

The current design separates source syntax from executable semantics. The language can express typed declarations and relationships, while later layers compile that source into a semantic model that can be persisted, queried and used for inference.

The goal is to make the engine useful both as a lore/query system on its own and, eventually, as a harness underneath richer world simulation.

## Current state

An initial end-to-end path exists across grammar, typed values, semantic representation, persistence, queries and inference. The design is still moving quickly, particularly around compatibility, incremental analysis and how historical semantic state should be represented.

{% todo "Replace this paragraph with the current repository milestone/ledger once the implementation settles enough that the site will not immediately drift out of date." %}

## Architecture

{% architecture "Lore compilation and query flow", "The boundaries are intentionally conceptual while the internal APIs are still evolving." %}
flowchart LR
  source[Lore source] --> parser[Chumsky parser]
  parser --> syntax[Parsed declarations]
  syntax --> ir[Typed IR]
  ir --> semantic[Semantic model]
  semantic --> incremental[Salsa incremental computation]
  semantic --> storage[World persistence]
  incremental --> query[Queries and inference]
  storage --> query
{% endarchitecture %}

## Interesting decisions

{% decision "Use Chumsky for the language front end", "accepted" %}
### Context

The grammar needs to remain expressive as the language grows, while still producing useful typed structures and diagnostics.

### Decision

Use Chumsky as the parser-combinator foundation rather than maintaining a hand-written parser.

### Trade-offs

Parser combinators make grammar evolution pleasant, but the boundary between syntax and semantic representation still needs discipline so grammar structures do not leak throughout the engine.
{% enddecision %}

{% decision "Use Salsa for incremental semantic computation", "accepted" %}
### Context

A world model creates dependency chains: changing one declaration can affect derived facts, diagnostics and queries without requiring every result to be recomputed.

### Decision

Build the semantic layer with Salsa-compatible boundaries so dependencies can be tracked and invalidated incrementally.

### Trade-offs

This imposes constraints on ownership and query structure early in the design. The benefit is a path toward responsive tooling and scalable recomputation rather than bolting incremental behaviour on later.
{% enddecision %}

## Roadmap

{% todo "Summarize the next stable milestones after the current syntax/semantic contracts are locked." %}

## What I learned

{% todo "Add your own reflection once there is enough implementation experience to distinguish real lessons from design expectations." %}
