---
type: service
title: Payments API
tags: [payments]
---

# Payments API

The payments API takes the orders of the shop and charges the card. It keeps no data of its own and
reads the [orders database](/databases/orders-db.md). A restart of the service is safe at any time.
