---
layout: work.njk
title: Durable deployment orchestration with Temporal
summary: Architected and demonstrated a migration path for Forge deployment infrastructure to Temporal for durable, observable execution.
type: work
status: ongoing
company: Atlassian
role: Architect / Senior Software Engineer
scope: Deployment orchestration
featured: true
order: 20
technologies:
  - Temporal
  - TypeScript
  - AWS
topics:
  - distributed-systems
  - platform-engineering
  - reliability
  - observability
  - architecture
impact:
  kind: reliability
  value: Defined a migration path toward durable, observable deployment execution and shaped a core part of the team's technical roadmap.
confidentiality: sanitized
related:
  - forge-tenant-isolation
draft: true
visibility: public
---

## Overview

I architected and demonstrated a migration path for Forge deployment infrastructure to Temporal. The aim was to move complex deployment execution toward a model where workflow state is durable, failures are explicit and long-running operations are easier to observe and recover.

The prototype and architecture work went on to define a core part of the team's technical roadmap.

## Problem

Deployment orchestration has an awkward combination of characteristics: operations can be long-running, individual steps can fail independently, retries need to be safe, and engineers need to understand what happened after the fact.

As these workflows become more complex, reliability logic can easily spread across application code, queues, persistence and recovery paths. The architectural question was whether durable workflow orchestration could make those guarantees more explicit.

## Constraints

{% todo "Describe the existing orchestration model, compatibility constraints and migration boundaries that are safe to share." %}

## My role

I designed the migration approach and built enough of the path to demonstrate that Temporal could support the deployment workload rather than treating it as a purely theoretical architecture recommendation.

{% todo "Add the exact prototype scope and the teams/stakeholders involved." %}

## Approach

The proposed direction makes the deployment workflow itself the durable unit of execution. Application code expresses the workflow and activities, while Temporal owns workflow state and recovery semantics.

{% architecture "Conceptual Temporal migration", "High-level model only; internal service boundaries are intentionally omitted." %}
flowchart LR
  request[Deployment request] --> workflow[Temporal workflow]
  workflow --> activities[Durable deployment activities]
  activities --> platform[Existing deployment services]
  workflow --> history[Durable workflow history]
{% endarchitecture %}

{% decision "Use durable workflow orchestration as an architectural primitive", "accepted" %}
### Context

Deployment reliability otherwise requires the application to recreate workflow state, retries, recovery and observability across several independent mechanisms.

### Decision

Use Temporal as the durable execution layer and migrate orchestration toward explicit workflows and activities.

### Trade-offs

Temporal introduces a substantial platform dependency and a different programming model. In return, workflow state and recovery become first-class concepts instead of application-specific infrastructure.
{% enddecision %}

## Outcome

The work demonstrated a credible migration path and helped establish durable orchestration as a core direction for the deployment platform.

{% todo "Update this section with what ultimately shipped, the rollout state, and any measurable operational improvements." %}

## Lessons

{% todo "Add the strongest lesson from evaluating Temporal against the existing deployment model." %}
