# Roadmap

## 0.1.0

Compare one constant-power job at every feasible start in one billing period. Show energy and peak charges separately, calculate attributed emissions, inspect differences from a reference and export a reproducible analysis. The browser and command run the same model.

## Future research questions

1. **Would the same hours still be attractive if the peak elsewhere changed?** Compare several explicit outside-peak and demand-rate assumptions. Test how ties and efficient starts change without ranking the assumptions.
2. **Does the hourly simplification hide a material peak?** Support metered subhourly intervals with complete coverage checks, verified demand windows and independently calculated bills.
3. **What can be concluded from measured inputs?** Add a case with an identified site permission basis, dated tariff, compatible grid factors and redistribution terms. Record original files, hashes, gaps and every transformation.
4. **How do multiple jobs interact?** Combine loads before calculating peak cost. Test capacity limits, overlapping jobs and an exact small-case reference before adding a scheduling algorithm.

These are open questions. The current model handles only the first release’s single-job assumptions.
