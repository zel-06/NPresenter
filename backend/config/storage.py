from storages.backends.s3 import S3Storage


class MediaStorage(S3Storage):
    def get_object_parameters(self, name):
        parameters = super().get_object_parameters(name)
        if name.startswith("screen/"):
            parameters["CacheControl"] = "no-store"
        return parameters
