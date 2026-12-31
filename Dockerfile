# Larva Vibe: Frank!Framework 10.3.0 met de larva-api-extensie (jar incl. gebouwde UI) erbij.
# Bouw eerst de jar: zie README (npm run build in larva-ui, daarna mvn package in larva-api).
FROM frankframework/frankframework:10.3.0@sha256:b08344567323547ea31d539a1d1fcaa3d4c52c8df355d9619b52cc9273eefc6f
COPY larva-api/target/larva-api.jar /usr/local/tomcat/webapps/ROOT/WEB-INF/lib/larva-api.jar
