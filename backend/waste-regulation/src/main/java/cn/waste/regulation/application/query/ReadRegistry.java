package cn.waste.regulation.application.query;

import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.repository.RegistryRepository;
import static cn.waste.regulation.domain.Values.require;

public record ReadRegistry(RegistryRepository repository) {
    public Registry preview() {
        return repository.preview();
    }

    public Registry state() {
        return repository.read();
    }

    public Evidence download(String id) {
        require(id.matches("[a-f0-9]{32}"), "找不到该凭证", 404);
        Evidence file = repository.file(id);
        file.verify();
        return file;
    }
}
