---
layout: work.njk
title: Forge app discovery data model redesign
summary: Redesigned the Forge app discovery data model in DynamoDB, with projected infrastructure cost savings of more than 50%.
type: work
status: completed
company: Atlassian
role: Senior Software Engineer
scope: Data modelling and infrastructure cost
featured: true
order: 30
technologies:
  - DynamoDB
  - AWS
  - TypeScript
topics:
  - databases
  - data-modelling
  - cost-engineering
  - architecture
impact:
  kind: metric
  value: Projected infrastructure cost reduction of more than 50%.
confidentiality: sanitized
draft: true
visibility: public
---

## Overview

I redesigned the DynamoDB schema behind Forge app discovery with the goal of aligning the data model more closely with its real access patterns and materially reducing infrastructure cost.

The resulting design was projected to reduce the relevant infrastructure cost by more than 50%.

## Problem

DynamoDB rewards a data model designed around known access patterns rather than a relational representation translated directly into tables and indexes. As a system evolves, an initially reasonable schema can accumulate unnecessary reads, indexes or duplicated access paths that become expensive at scale.

This project revisited the discovery data model from the access patterns upward rather than treating the existing schema as fixed.

{% todo "Describe the original cost driver and access patterns at a level that is both useful and safe to publish." %}

## My role

I led the schema redesign and worked through the trade-offs between access efficiency, operational simplicity and migration risk.

{% todo "Add collaborators, review process and whether you also owned the migration/rollout." %}

## Approach

The redesign started with the queries the system actually needed to answer and worked backward into keys, indexes and stored representations.

{% decision "Design from access patterns rather than existing entity shapes", "accepted" %}
### Context

In DynamoDB, table structure is an implementation of access patterns. Preserving an inherited entity-oriented representation can make simple product behaviour surprisingly expensive.

### Decision

Treat the required reads and writes as the primary design input, then choose keys and indexes that make those operations direct.

### Trade-offs

This can make a DynamoDB model less intuitive to engineers expecting relational normalization, and it places more importance on understanding future access patterns before changing the schema.
{% enddecision %}

## Architecture

{% todo "Add a sanitized old/new key-and-index diagram. Avoid publishing internal identifiers or sensitive cardinality information." %}

## Outcome

The proposed data model was projected to reduce infrastructure cost by more than 50% while continuing to support the required discovery access patterns.

{% todo "Confirm whether the redesigned schema shipped. If so, change status to shipped and replace projected impact with measured impact where available." %}

## Lessons

{% todo "Add what this project taught you about DynamoDB modelling, cost visibility or schema migration." %}
