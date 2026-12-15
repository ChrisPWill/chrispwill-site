---
layout: lab.njk
title: Language learning system
summary: A language-learning system combining SRS, morpheme frequency and subtitle-derived context, initially targeting Korean and Japanese.
type: lab
status: active
stage: idea
role: Creator
featured: true
order: 20
technologies:
  - Bun
  - Effect
  - PostgreSQL
  - React
  - Python
topics:
  - language-learning
  - architecture
  - automation
  - data-modelling
draft: true
visibility: public
---

## Why

Most language-learning tools optimize one part of the problem: spaced repetition, dictionaries, subtitles or vocabulary frequency. I want a system where those pieces reinforce each other.

The core idea is to import material I actually consume, understand its words and morphemes, connect that evidence to reusable vocabulary identities, and use it to influence what the SRS considers valuable to learn next.

Korean and Japanese are the initial test languages because they force the data model to handle morphology and tokenization rather than assuming whitespace-separated words are enough.

## What it does

The planned system combines:

- subtitle and text import;
- language-specific NLP and morpheme analysis;
- vocabulary/frequency information;
- spaced-repetition scheduling;
- typed inventory of observed language items; and
- a React interface for reviewing and exploring the resulting data.

## Current state

The architecture and milestone plan are defined, but the implementation state should be updated before this page is published.

{% todo "Set stage to the real implementation maturity and replace this section with what currently works end-to-end." %}

## Architecture

{% architecture "Initial language-learning architecture", "The application stays TypeScript-first while language-specific NLP runs behind a typed Python process boundary." %}
flowchart LR
  ui[React + Vite + TanStack] --> api[Effect backend on Bun]
  api --> db[PostgreSQL]
  api --> jobs[pg-boss when needed]
  api --> nlp[Typed Python NLP subprocess]
  imports[Subtitle / text import] --> api
  nlp --> linguistic[Morphemes and linguistic analysis]
  linguistic --> db
  db --> srs[SRS and study selection]
  srs --> ui
{% endarchitecture %}

## Interesting decisions

{% decision "Use an Effect-native backend", "accepted" %}
The backend is intentionally organized around Effect rather than using Effect as a utility library inside a conventional framework. That keeps typed errors, resource lifecycles and service boundaries consistent across the application.
{% enddecision %}

{% decision "Keep NLP in a typed Python subprocess", "accepted" %}
Python has the strongest practical NLP ecosystem for the languages I want to support. Rather than forcing those libraries into the JavaScript runtime, the application treats NLP as a typed process boundary that can evolve independently.
{% enddecision %}

{% decision "Use PostgreSQL from day one", "accepted" %}
The data model has enough relationships, history and analytical queries that starting with PostgreSQL is simpler than designing around a temporary local database and migrating later. Selective event-style history can be added only where it creates real value.
{% enddecision %}

## Roadmap

{% todo "Condense the existing milestone document into 4–6 milestones suitable for a public project page." %}

## What I learned

{% todo "Leave blank until implementation produces lessons worth publishing." %}
