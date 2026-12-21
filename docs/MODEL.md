# What changes if the start time moves?

Every row compares the same hypothetical job with a site that does not run the job. A second comparison subtracts the selected reference start. This separates the cost of **adding** a run from the cost of **moving** one.

## Inputs and boundaries

Use one billing period, consecutive one-hour intervals in UTC and a single site. Each hour has a base site load excluding the job, a price per kWh and an average grid factor in grams of CO₂e per kWh. Supply the highest demand elsewhere in the billing period. If there are no other hours, enter zero. If the rest of the period is unknown, label any estimate in the source note and compare multiple assumptions.

The same fixed-power job must fit wholly inside the supplied hours. For a job lasting `d` hours in a series of `n` hours, the model considers `n − d + 1` starts. There are no interruptions, forbidden times or constraints other than the window. The last start includes the final supplied hour. End times are exclusive.

## Accounting

Let `P` be job power in kW, `B[t]` the base kW and `S` the hours of one candidate. Each hour adds `P × 1 h` of energy in kWh. All money is in USD.

```text
original peak  = max(outside peak, max B[t] over all supplied hours)
new peak       = max(original peak, max (B[t] + P) over S)
energy charge  = sum over S of (P × 1 h × price[t])
peak charge    = (new peak − original peak) × demand rate
added cost     = energy charge + peak charge
attributed kg  = sum over S of (P × 1 h × grid factor[t]) / 1000
difference     = candidate result − selected reference result
```

The peak increase is charged once, even when several hours exceed the old peak. A negative energy price contributes a credit. The incremental demand charge cannot be negative. Changing the reference changes only the differences. The other site load stays fixed and cancels in the energy and emissions comparisons.

A start is **efficient** when no other start is at least as good on both measures and strictly better on one. This uses exact values. Tied minima keep every tied start, including a start that is worse on the other measure. Identical outcomes receive identical flags. A shortlist does not express a preference between money and emissions.

## Check the arithmetic

In the hypothetical [workshop](../examples/shift.json), a 20 kW job runs for two hours. Each candidate adds 40 kWh. The peak elsewhere is 100 kW, above the highest base hour of 93 kW. The demand charge is $4 per kW.

| Quantity | 10:00–12:00 UTC | 14:00–16:00 UTC |
| --- | --- | --- |
| Energy | 20 × (0.10 + 0.09) = $3.80 | 20 × (0.08 + 0.07) = $3.00 |
| Demand during the job | 92 and 95 kW | 106 and 113 kW |
| Billing peak | 100 kW | 113 kW |
| Added demand charge | (100 − 100) × 4 = $0 | (113 − 100) × 4 = $52 |
| Total added cost | $3.80 | $55.00 |
| Attributed emissions | 20 × (500 + 520) / 1,000 = 20.4 kg | 20 × (100 + 140) / 1,000 = 4.8 kg |

That $0.80 energy saving is smaller than the extra $52 peak charge. If another hour in the period sets a 113 kW peak, neither start raises the peak and the 14:00 option costs $3. The same result occurs if the demand rate is zero.

## Numerical precision

Integers represent power, prices and factors in thousandths. Products accumulate in millionths of a dollar or millionths of a gram. The model uses `BigInt` for all quantities, totals, differences and comparisons. The chart uses approximate widths and shows exact decimal labels. The schedule index and UTC conversion use ordinary integers within their exact range. The billing model does not round charges at the interval or invoice level.

## Sources and limits

- The [U.S. Department of Energy’s Federal Demand Flexibility guide](https://www.energy.gov/cmei/femp/federal-demand-flexibility) describes billing-period peak demand charges and load shifting. The single hourly peak and rate here are simplifying assumptions. Real tariffs can use different intervals, windows, ratchets, minimum bills and other rules.
- The [U.S. Environmental Protection Agency’s eGRID FAQ, questions 12 and 13](https://www.epa.gov/egrid/frequent-questions-about-egrid) distinguishes electricity-use accounting from avoided-emissions analysis. This lab assigns emissions to the job using average hourly factors supplied with the scenario. It does not model dispatch, marginal generation, grid losses or the causal effect of shifting a load.

We consulted these sources and the [DOE web policies](https://www.energy.gov/web-policies) and [EPA copyright notice](https://www.epa.gov/web-policies-and-procedures/epa-disclaimers) on December 20, 2026 Pacific time. They provide background only. All example values were invented for this lab. The repository includes no agency data, tables, logos or artwork. Anyone contributing a measured profile should verify disclosure and reuse rights, region, timestamps and compatible system boundaries.
