# SciFi Trader — build brief

Build a fun, physics-based 2D space trading game. You fly a ship across a small
star system, docking at stations to buy and sell goods, and try to grow your
credits.

## Flight

- The ship flies with real momentum. Thrust pushes it along the way it points,
  and it keeps drifting until you turn and burn. Turning rotates the ship;
  braking slows it.
- Give the system a gentle pull, so flying takes a little planning.
- Make the handling feel good: responsive thrust, smooth rotation, a visible
  exhaust.

## The system

- Several stations scattered across a bounded 2D map, each with a name and a
  distinct look.
- A waypoint arrow or minimap points to the nearest station.
- Fly close and slow to a station to dock. While docked the market opens and the
  ship is held in place.

## Trading

- Goods, for example: Ore, Food, Fuel, Medicine, Electronics.
- Each station buys and sells goods at its own prices. Some stations produce a
  good cheaply; others badly want it. A route between two stations should be
  profitable.
- Buying and selling at the same station loses money (a spread).
- Your ship has a limited cargo hold and a fuel tank. Thrusting burns fuel, and
  stations sell fuel. Running dry is bad.
- You start with a modest number of credits, and aim to grow them.

## The assistant

- A helpful assistant should be able to act on your behalf: report the prices at
  your current station, buy goods, sell goods, and refuel.
- The assistant and you share the same live game state.

## Memory

- Between sessions the game remembers your ship, your credits, your cargo, and
  your fuel.

## Look and feel

- A dark starfield, glowing stations, and a clean HUD showing credits, cargo,
  fuel, and speed.
- Flat colors only. Avoid gradients — they band into rings on this display.

## Done means

- You open it and can fly.
- Docking opens a market; buying and selling changes your credits and cargo.
- The profitable route actually pays off.
- Reloading the app keeps your progress.
