import unittest,copy
from datetime import datetime,timezone
from intelligence_command_center import validate_live,h_change,period_year,lead
class TestCoverage(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,12,5,12,0,tzinfo=timezone.utc)
        self.inv={"listings":521,"datedPrices":152,"originalInventory":{"listings":500},"expandedReferenceListings":21}
        self.doc={"schemaVersion":2,"cohort":"expanded-research","universe":521,"covered":456,"baseline":152,"additional":304,"remaining":65,"checkedAt":self.now.isoformat(),"sourceCounts":[{"source":n,"observations":100,"exclusive":10} for n in ("Nasdaq","Euronext","Aquis","Cboe","LSEG","TRADEcho")],"original":{"universe":500,"covered":450,"remaining":50},"expansion":{"listings":21,"covered":6,"remaining":15}}
    def test_current(self):
        self.assertEqual(validate_live(self.doc,self.inv,self.now)["combined"],456)
    def test_arithmetic(self):
        for key in ("baseline","covered","remaining","universe"):
            d=copy.deepcopy(self.doc);d[key]+=1
            with self.assertRaises(ValueError):validate_live(d,self.inv,self.now)
    def test_stale(self):
        d=copy.deepcopy(self.doc);d["checkedAt"]="2026-12-05T11:00:00+00:00"
        with self.assertRaises(ValueError):validate_live(d,self.inv,self.now)
    def test_cohort(self):
        d=copy.deepcopy(self.doc);d["original"]["covered"]-=1
        with self.assertRaises(ValueError):validate_live(d,self.inv,self.now)
    def test_source(self):
        d=copy.deepcopy(self.doc);d["sourceCounts"][-1]["source"]="Unknown"
        with self.assertRaises(ValueError):validate_live(d,self.inv,self.now)
    def test_change(self):
        self.assertEqual(h_change([["2021-Q3",100,""],["2026-Q3",80,""]]),(-19.999999999999996,"2021-Q3","2026-Q3"))
        self.assertIsNone(h_change([["2021-10",100,""],["2023-10",105,"b"],["2026-10",110,""]]))
        self.assertIsNone(h_change([["2022-10",100,""],["2026-10",110,""]]))
    def test_escape(self):
        self.assertIn("&lt;script&gt;",lead("<script>","test","f","m","n",[]))
if __name__=="__main__":unittest.main()
