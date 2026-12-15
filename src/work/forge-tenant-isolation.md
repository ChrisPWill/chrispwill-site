---
layout: work.njk
title: Tenant-isolated Forge app deployments
summary: Led a six-month migration of Forge deployment infrastructure toward tenant-isolated execution, laying groundwork for cell-based architecture.
type: work
status: shipped
company: Atlassian
role: Technical Lead
scope: Forge deployment architecture
featured: true
order: 10
technologies:
  - TypeScript
  - AWS
topics:
  - distributed-systems
  - platform-engineering
  - architecture
  - reliability
impact:
  kind: business
  value: Established the foundation for cell-based deployment architecture and unblocked adoption for large enterprise customers.
confidentiality: sanitized
related:
  - temporal-deployment-orchestration
draft: true
visibility: public
---

## Overview

Within Atlassian's Ecosystem Deployments team, I led a five-engineer team through a six-month migration of the Forge deployment path toward tenant-isolated execution. The work established an architectural foundation for a more cell-oriented model while addressing isolation requirements important to Atlassian's largest enterprise customers.

## Problem

The deployment platform needed stronger isolation between customer workloads without treating an established, customer-facing deployment path as a greenfield system.

The interesting problem was therefore not simply "design a more isolated architecture." It was how to move toward that architecture while continuing to operate and evolve the existing platform.

## Constraints

- The migration affected a live deployment path rather than a new service.
- Existing customer and developer-facing behaviour needed to remain stable through the transition.
- The target architecture needed to create a useful foundation for future cell-based isolation rather than solve a single narrow requirement.

{% todo "Add the exact scale, rollout constraints, compatibility requirements and operational risks that are safe to discuss publicly." %}

## My role

I led the five-engineer effort and was responsible for helping turn the target architecture into an incremental migration that the team could execute over roughly six months. That included technical direction, sequencing, coordination and keeping the migration aligned with the longer-term platform architecture.

{% todo "Clarify which architecture decisions you personally owned versus decisions made collectively by the team." %}

## Approach

The migration treated tenant isolation as an architectural transition rather than a flag-day rewrite. The goal was to introduce the new isolation boundaries incrementally while preserving a path from the existing deployment model toward a cell-based architecture.

{% decision "Migrate incrementally rather than replace the deployment path", "accepted" %}
### Context

The deployment path was already serving customers, so a complete replacement would have concentrated technical and rollout risk into a single cutover.

### Decision

Structure the work as a staged migration toward tenant-isolated execution, allowing the architecture and rollout to evolve together.

### Trade-offs

An incremental migration carries temporary complexity because old and new assumptions can coexist. The payoff is smaller failure domains, easier validation and a much more controllable rollout.
{% enddecision %}

## Architecture

{% todo "Add a sanitized before/after architecture diagram once the safe level of implementation detail is clear." %}

## Outcome

The migration established the foundation for tenant-isolated, cell-oriented deployment infrastructure and removed an important blocker for enterprise adoption.

## Lessons

{% todo "Add your own retrospective: what was unexpectedly difficult, what you would repeat, and what you would change on another migration of this size." %}
