---
layout: lab.njk
title: Autocraft
summary: A first-person voxel factory-game prototype focused on physical logistics, automation and building across a fully editable 3D world.
type: lab
status: active
stage: prototype
role: Creator
featured: true
order: 30
technologies:
  - Rust
  - Bevy
topics:
  - game-systems
  - simulation
  - automation
  - architecture
draft: true
visibility: public
---

## Why

Factory games are at their best when the factory feels like a thing you designed rather than a collection of abstract production menus. Autocraft is an experiment in pushing that feeling into a first-person voxel world where terrain, floors, logistics and machines all occupy real space.

The project deliberately starts with a small Bevy-only vertical slice instead of trying to design an entire production game up front.

## What it does

The design centers on a grid-aligned voxel world with finite vertical space, excavation and construction, multiblock machines, face-mounted components and logistics that can expand across multiple elevations.

The longer-term systems include belts and inserters, fluids, mechanical and electrical power, programmable control, blueprints and automated construction.

## Current state

The prototype is scoped around first-person movement, editable terrain, item logistics and surface construction. A large part of the work so far has been locking world and factory rules so implementation can proceed without repeatedly redefining the simulation model.

{% todo "Update this with the exact playable features currently implemented in the repository." %}

## Architecture

{% architecture "Autocraft system layers", "A deliberately high-level view of the simulation dependencies." %}
flowchart LR
  world[Voxel world] --> build[Construction and excavation]
  build --> logistics[Item logistics]
  logistics --> machines[Machines and processing]
  machines --> power[Mechanical / electrical power]
  machines --> fluids[Fluid networks]
  logistics --> control[Programmable control]
  power --> machines
  fluids --> machines
{% endarchitecture %}

## Interesting decisions

{% decision "Use a grid-aligned voxel world", "accepted" %}
The world and factory share a spatial grammar. Terrain, foundations, machines and attachments all align to the voxel/grid model, which keeps construction rules legible and makes multi-level factories a first-class part of the game rather than a special case.
{% enddecision %}

{% decision "Support multiblock machines and physical connections", "accepted" %}
Machines can occupy meaningful space and expose fixed ports or face attachments. Power, fluids and logistics therefore become layout problems rather than invisible global networks.
{% enddecision %}

{% decision "Build the vertical slice before the megabase", "accepted" %}
The design aims at large factories eventually, but the first implementation target is deliberately small: prove that movement, terrain, construction and logistics feel good before optimizing for extreme scale.
{% enddecision %}

## Roadmap

{% todo "Turn the current prototype milestones into a concise public roadmap and mark what is already complete." %}

## What I learned

{% todo "Add reflections after the vertical slice is playable enough to expose the real design trade-offs." %}
