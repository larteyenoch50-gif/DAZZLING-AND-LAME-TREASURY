# Dazzling & Lame Treasury

The finance side of the group site. It uses the same Firebase project, logins and data as the main site
(https://larteyenoch50-gif.github.io/DAZZLING-AND-LAME-2.0/), so anything approved here shows up there at once.

- The Treasurer writes vouchers (PVs): payments, budgets/itineraries and other income.
- The President (admin) approves or rejects them. Approving posts the money to the main site's Finance page.
- Cashbook, budget vs actual and monthly summary are built from the same data as the main site.

Before first use: paste `firestore-rules-to-add.txt` into the Firebase rules (inside the existing documents block) and press Publish.
Demo mode (nothing saved online): add `?demo=1` to the address.
