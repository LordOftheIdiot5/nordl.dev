"""Rebuild the Live map reference assets from reviewed local inputs (Shapely 2)."""
import csv
import json
from pathlib import Path
import sys
from shapely.geometry import LineString, box, shape


def emit(path, key, data, credit):
    content = json.dumps(data, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    path.write_text("// " + credit + "\nwindow." + key + "=" + content + ";\n", encoding="utf-8")


def paths(g, tolerance):
    if g.is_empty:
        return []
    if hasattr(g, "geoms"):
        return [p for line in g.geoms for p in paths(line, tolerance)]
    if g.geom_type != "LineString" or g.length < tolerance:
        return []
    return [[[round(y, 5), round(x, 5)] for x, y in g.simplify(tolerance).coords]]


def build(src, target):
    def load(file):
        return json.loads((src/file).read_bytes())
    # ODbL database kept separately from the other reference layers.
    harbours = {}
    for city, bounds in [("Boston",(-71.075,42.215,-70.865,42.475)), ("Toulon", (5.822,43.028,6.037,43.156)), ("Brisbane",(152.91,-27.61,153.206,-27.343))]:
        clip = box(*bounds)
        rows = load(city+".json")
        d = harbours[city] = dict(date=rows["osm3s"]["timestamp_osm_base"], shore=[], pier=[], stops=[], river=[])
        for r in rows["elements"]:
            tags = r.get("tags", {})
            if r["type"]=="node":
                if tags.get("amenity")=="ferry_terminal" and tags.get("name"):
                    d["stops"].append([r["lat"],r["lon"],tags["name"][:48]])
                continue
            if len(r.get("geometry", [])) < 2:
                continue
            role = "pier" if tags.get("man_made")=="pier" else "river" if tags.get("waterway")=="river" else "shore"
            if role=="river" and city!="Brisbane":
                continue
            line = LineString([(v["lon"],v["lat"]) for v in r["geometry"]])
            d[role].extend(paths(line.intersection(clip),.000045))
        assert d["shore"] and d["stops"]
    emit(target/"harbours.js","NordlHarbours",harbours,"© OpenStreetMap contributors · adapted, ODbL 1.0 · https://www.openstreetmap.org/copyright")
    ports=[]
    for f in load("ports.json")["features"]:
        x,y=f["geometry"]["coordinates"]
        p=f["properties"]
        if p.get("name") and -90<=y<=90 and -180<=x<=180:
            ports.append([round(y,3),round(x,3),p["name"],p["scalerank"]])
    ports.sort(key=lambda r:r[3])
    with (src/"air.csv").open(encoding="utf-8-sig") as file:
        air=[[round(float(a["latitude_deg"]),3),round(float(a["longitude_deg"]),3),a["iata_code"]]
             for a in csv.DictReader(file) if a["scheduled_service"]=="yes" and a["type"]=="large_airport" and len(a["iata_code"])==3]
    plants=load("plants.json")
    assert plants["release_year"]==2021 and plants["license"]=="https://creativecommons.org/licenses/by/4.0/"
    stations=sorted([[round(p["geometry"][1],2),round(p["geometry"][0],2),p["name"],p["fuel"],p["capacity_mw"]]
                     for p in plants["rows"] if (p["capacity_mw"] or 0)>=1000],key=lambda r:-r[-1])
    coastline=[]
    for f in load("coast.json")["features"]:
        g=shape(f["geometry"])
        if g.length>.65:
            coastline.extend(paths(g,.075))
    assert len(ports)>500 and len(air)>100 and stations
    emit(target/"map-reference.js","NordlReference",dict(ports=ports,air=air,stations=stations,coast=coastline),
         "Natural Earth 1:10m ports and coastlines, OurAirports · public domain. "+plants["attribution"]+" · filtered and rounded · CC BY 4.0")
    print("Ports, airports, stations, coastlines",len(ports),len(air),len(stations),len(coastline))


if __name__=="__main__":
    build(Path(sys.argv[1]),Path(__file__).resolve().parents[1]/"live")
