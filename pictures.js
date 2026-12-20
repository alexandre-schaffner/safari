import { validPhoto } from "./catalog-extra.js";
import { check } from "./calc.js";

export function resolveGallery(row, pictures) {
  if (!row.gallery) return;
  row.gallery = row.gallery.map(({ picture, caption, rank }) => {
    const file = pictures.find(
      (p) => p.category === "pictures" && p.id === picture,
    );
    return {
      picture,
      caption,
      rank,
      photo: file?.photo,
      photoCaption: caption || file?.photoCaption,
    };
  });
}

export function pictureIndex({ catalog, contracts, suppliers }) {
  for (const file of catalog.filter((p) => p.category === "pictures")) {
    file.pictureId = file.id;
    file.uses = [];
    for (const service of [...contracts, ...catalog]) {
      if (!service.gallery?.some((x) => x.picture === file.id)) continue;
      const s = suppliers.find((x) => x.id === service.supplier);
      const region = s?.region || service.region,
        country = s?.country || service.country;
      const lookup = (category, name) =>
        catalog
          .filter(
            (c) =>
              c.category === category &&
              name &&
              c.name === name &&
              (category !== "regions" ||
                !country ||
                !c.country ||
                c.country === country),
          )
          .map((c) => c.id)
          .join(", ");
      file.uses.push(
        [
          service.id,
          service.name,
          s?.name || service.supplierName,
          lookup("regions", region),
          region,
          lookup("countries", country),
          country,
        ]
          .filter(Boolean)
          .join(" · "),
      );
    }
    file.health = !validPhoto(file.photo)
      ? "Fichier absent"
      : file.uses.length
        ? "Liée"
        : "Orpheline";
  }
}

export async function storeGallery(query, row) {
  if (validPhoto(row.photo)) {
    const [known] = await query(
      "select id from catalog where agency=$1 and kind='pictures' and data->>'photo'=$2",
      row.photo,
    );
    const picture = known?.id || crypto.randomUUID();
    if (!known)
      await query(
        "insert into catalog values($1,$2,'pictures',$3::jsonb)",
        picture,
        JSON.stringify({
          name: row.name,
          category: "pictures",
          photo: row.photo,
          fileName: row.photoFile || picture + ".jpg",
          photoCaption: row.photoCaption,
        }),
      );
    row.gallery = [
      { picture, caption: row.photoCaption, rank: 0 },
      ...(row.gallery || []),
    ];
    delete row.photo;
    delete row.photoCaption;
    delete row.photoFile;
  }
  if (!row.gallery) return;
  row.gallery = row.gallery.map(({ picture, caption, rank }) => ({
    picture,
    caption,
    rank,
  }));
  for (const { picture } of row.gallery)
    check(
      (
        await query(
          "select id from catalog where agency=$1 and kind='pictures' and id=$2 for share",
          picture,
        )
      ).length,
      "Photo introuvable.",
    );
}

export async function migratePictures(query) {
  for (const table of ["catalog", "contracts"]) {
    const filter = table === "catalog" ? " and kind in ('legs','content')" : "";
    for (const { id, data } of await query(
      "select id,data from " +
        table +
        " where agency=$1 and data ? 'photo'" +
        filter +
        " for update",
    )) {
      if (!validPhoto(data.photo)) continue;
      await storeGallery(query, data);
      await query(
        "update " + table + " set data=$3::jsonb where agency=$1 and id=$2",
        id,
        JSON.stringify(data),
      );
    }
  }
}
